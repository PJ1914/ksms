import { Inject, Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { randomUUID } from 'node:crypto';
import type { TenantContext } from '../../common/auth/auth.types';
import { RolePermissionService } from '../../common/auth/role-permission.service';
import { AppException } from '../../common/errors/app.exception';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { shopSubscription } from '../../common/subscription/shop-subscription';
import { todayInIndia } from '../../common/utils/dates';
import { uuidv7 } from '../../common/utils/ids';
import { ENV, type Env } from '../../config/config.module';
import type { Db } from '../../database/db.types';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { AuditService } from '../audit/audit.service';
import { SalesService } from '../sales/sales.service';
import {
  CANCELLABLE,
  KITCHEN_STEPS,
  MAX_ORDERS_PER_TABLE,
  OrderPlanError,
  PAYABLE,
  PAY_NOW_WINDOW_MS,
  TABLE_WINDOW_MS,
  planOrder,
  shopIsOpen,
  type MenuEntry,
} from './domain/order-rules';
import { hashToken, looksLikeToken, statusTokenFor } from './domain/tokens';
import type { OrderStatusDto, PayOrderDto, PlaceOrderDto } from './ordering.dto';

interface Meta {
  correlationId?: string;
  ipAddress?: string;
}

const notFound = () => new AppException('NOT_FOUND', 'Not found', 404);
const money = (d: Prisma.Decimal | Decimal) => new Decimal(d.toString()).toFixed(2);

const ORDER_INCLUDE = {
  items: { orderBy: { id: 'asc' as const } },
  table: { select: { label: true } },
} satisfies Prisma.FoodOrderInclude;
type OrderRow = Prisma.FoodOrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

/**
 * Ordering (docs/architecture/ORDERING.md): the public QR menu and order endpoints, and the counter and kitchen
 * side. Every public query is scoped by the table or order the secret token resolves to, nothing else.
 */
@Injectable()
export class OrderingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly sales: SalesService,
    private readonly rolePerms: RolePermissionService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  // ---------------------------------------------------------------- public side

  private async tableByToken(token: string) {
    if (!looksLikeToken(token)) throw notFound();
    const table = await this.prisma.foodTable.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { id: true, label: true, isActive: true, organizationId: true, branchId: true },
    });
    if (!table || !table.isActive) throw notFound();
    return table;
  }

  /** Shop name and whether it takes orders now: owner switch on, subscription not EXPIRED or LOCKED. */
  private async shopInfo(db: Db, organizationId: string) {
    const org = await db.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: {
        name: true,
        settings: true,
        lockStatus: true,
        lockedAt: true,
        subscription: {
          select: {
            endsAt: true,
            graceDays: true,
            plan: { select: { code: true, isTrial: true } },
          },
        },
      },
    });
    const switchOn = (org.settings as { foodOpen?: boolean } | null)?.foodOpen !== false;
    const state = shopSubscription(org).state;
    return { name: org.name, open: shopIsOpen(switchOn, state), switchOn };
  }

  private async menuOf(db: Db, organizationId: string): Promise<Map<string, MenuEntry>> {
    const rows = await db.product.findMany({
      where: {
        organizationId,
        kind: 'MENU_ITEM',
        status: 'ACTIVE',
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        isVeg: true,
        isAvailable: true,
        category: { select: { name: true, sortOrder: true } },
        prices: { where: { isActive: true, quantity: 1 }, select: { unitId: true, price: true } },
        conversions: {
          where: { isSaleUnit: true },
          select: { unitId: true, unit: { select: { code: true, name: true } } },
        },
      },
      orderBy: [{ category: { sortOrder: 'asc' } }, { name: 'asc' }],
    });
    return new Map(
      rows.map((p) => {
        const unit = new Map(p.conversions.map((c) => [c.unitId, c.unit]));
        const options = p.prices.flatMap((x) => {
          const u = unit.get(x.unitId);
          return u
            ? [
                {
                  unitId: x.unitId,
                  label: u.code === 'PCS' ? '' : u.name,
                  price: new Decimal(x.price.toString()),
                },
              ]
            : [];
        });
        return [
          p.id,
          {
            id: p.id,
            name: p.name,
            isVeg: p.isVeg,
            isAvailable: p.isAvailable,
            options,
            group: p.category?.name ?? 'Other',
          } as MenuEntry & { group: string },
        ];
      }),
    );
  }

  async publicMenu(token: string) {
    const table = await this.tableByToken(token);
    const shop = await this.shopInfo(this.prisma, table.organizationId);
    const menu = await this.menuOf(this.prisma, table.organizationId);
    const groups = new Map<string, unknown[]>();
    for (const m of menu.values()) {
      if (m.options.length === 0) continue;
      const g = (m as MenuEntry & { group: string }).group;
      const list = groups.get(g) ?? [];
      list.push({
        id: m.id,
        name: m.name,
        veg: m.isVeg !== false,
        available: m.isAvailable,
        options: m.options.map((o) => ({
          unitId: o.unitId,
          label: o.label,
          price: money(o.price),
        })),
      });
      groups.set(g, list);
    }
    return {
      shopName: shop.name,
      table: table.label,
      open: shop.open,
      groups: [...groups].map(([name, items]) => ({ name, items })),
    };
  }

  /** Places an order. The returned `orderId` is internal: the controller turns it into the customer's status token. */
  async placeOrder(token: string, rawKey: unknown, dto: PlaceOrderDto) {
    const key = this.idempotency.requireKey(rawKey);
    const table = await this.tableByToken(token);
    const { result } = await this.idempotency.execute(
      table.organizationId,
      key,
      'POST /public/orders',
      { tableId: table.id, ...dto },
      async (tx) => {
        const shop = await this.shopInfo(tx, table.organizationId);
        if (!shop.open)
          throw new AppException('SHOP_CLOSED', 'The shop is not taking orders now', 409);

        const recent = await tx.foodOrder.count({
          where: { tableId: table.id, createdAt: { gt: new Date(Date.now() - TABLE_WINDOW_MS) } },
        });
        if (recent >= MAX_ORDERS_PER_TABLE) {
          throw new AppException(
            'RATE_LIMITED',
            'Too many orders from this table. Please ask the counter',
            429,
          );
        }

        const menu = await this.menuOf(tx, table.organizationId);
        let plan;
        try {
          plan = planOrder(
            menu,
            dto.items.map((i) => ({
              productId: i.productId,
              unitId: i.unitId,
              quantity: Number(i.quantity),
              note: i.note,
            })),
          );
        } catch (e) {
          if (e instanceof OrderPlanError) {
            throw new AppException(e.code, e.message, e.code === 'SOLD_OUT' ? 409 : 422, {
              productId: e.productId,
            });
          }
          throw e;
        }
        if (plan.lines.some((l) => l.quantity < 1)) {
          throw new AppException('VALIDATION_ERROR', 'Quantity must be at least 1', 422);
        }

        const orderId = uuidv7();
        const statusToken = statusTokenFor(this.env.JWT_ACCESS_SECRET, orderId);
        const online = dto.payMode === 'ONLINE';
        const date = todayInIndia();

        // Order numbers restart each day. A concurrent order may take the same number: the unique index
        // refuses it and we try the next one.
        for (let attempt = 0; ; attempt++) {
          const last = await tx.foodOrder.aggregate({
            where: { branchId: table.branchId, orderDate: new Date(`${date}T00:00:00Z`) },
            _max: { orderNo: true },
          });
          const orderNo = (last._max.orderNo ?? 0) + 1;
          try {
            await tx.$executeRaw`SAVEPOINT order_no`;
            await tx.foodOrder.create({
              data: {
                id: orderId,
                organizationId: table.organizationId,
                branchId: table.branchId,
                tableId: table.id,
                orderDate: new Date(`${date}T00:00:00Z`),
                orderNo,
                state: online ? 'AWAITING_PAYMENT' : 'AWAITING_ACCEPT',
                payMode: dto.payMode,
                statusTokenHash: hashToken(statusToken),
                customerName: dto.name?.trim() || null,
                customerPhone: dto.phone?.trim() || null,
                total: plan.total.toFixed(2),
                payKey: randomUUID(),
                expiresAt: online ? new Date(Date.now() + PAY_NOW_WINDOW_MS) : null,
                items: {
                  create: plan.lines.map((l) => ({
                    productId: l.productId,
                    unitId: l.unitId,
                    name: l.name,
                    unitLabel: l.unitLabel,
                    quantity: l.quantity,
                    unitPrice: l.unitPrice.toFixed(2),
                    lineTotal: l.lineTotal.toFixed(2),
                    note: l.note,
                  })),
                },
              },
            });
            await tx.$executeRaw`RELEASE SAVEPOINT order_no`;
            return {
              orderId,
              orderNumber: orderNo,
              total: plan.total.toFixed(2),
              state: online ? 'AWAITING_PAYMENT' : 'AWAITING_ACCEPT',
            };
          } catch (e) {
            if (
              attempt < 4 &&
              e instanceof Prisma.PrismaClientKnownRequestError &&
              e.code === 'P2002'
            ) {
              await tx.$executeRaw`ROLLBACK TO SAVEPOINT order_no`;
              continue;
            }
            throw e;
          }
        }
      },
    );
    const { orderId, ...rest } = result;
    return { ...rest, statusToken: statusTokenFor(this.env.JWT_ACCESS_SECRET, orderId) };
  }

  async publicStatus(token: string) {
    if (!looksLikeToken(token)) throw notFound();
    const found = await this.prisma.foodOrder.findUnique({
      where: { statusTokenHash: hashToken(token) },
      select: { id: true, organizationId: true, branchId: true },
    });
    if (!found) throw notFound();
    await this.expireStale(found.organizationId, found.branchId, found.id);
    const o = await this.prisma.foodOrder.findUniqueOrThrow({
      where: { id: found.id },
      include: ORDER_INCLUDE,
    });
    return {
      orderNumber: o.orderNo,
      table: o.table.label,
      state: o.state,
      paymentState: o.paymentState,
      payMode: o.payMode,
      total: money(o.total),
      items: o.items.map((i) => ({
        name: i.name,
        option: i.unitLabel,
        quantity: i.quantity,
        lineTotal: money(i.lineTotal),
        note: i.note,
      })),
      createdAt: o.createdAt,
    };
  }

  // ---------------------------------------------------------------- expiry

  /** Pay-now orders not paid in time become EXPIRED. Checked when orders are read; no timer needed. */
  private async expireStale(organizationId: string, branchId?: string, id?: string) {
    await this.prisma.foodOrder.updateMany({
      where: {
        organizationId,
        ...(branchId ? { branchId } : {}),
        ...(id ? { id } : {}),
        state: 'AWAITING_PAYMENT',
        paymentState: 'UNPAID',
        expiresAt: { lt: new Date() },
      },
      data: { state: 'EXPIRED' },
    });
  }

  // ---------------------------------------------------------------- staff side

  private async view(rows: OrderRow[]) {
    const ids = [...new Set(rows.map((r) => r.acceptedBy).filter((x): x is string => !!x))];
    const users = ids.length
      ? await this.prisma.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, fullName: true },
        })
      : [];
    const name = new Map(users.map((u) => [u.id, u.fullName]));
    return rows.map((o) => ({
      id: o.id,
      orderNumber: o.orderNo,
      table: o.table.label,
      state: o.state,
      paymentState: o.paymentState,
      payMode: o.payMode,
      total: money(o.total),
      customerName: o.customerName,
      customerPhone: o.customerPhone,
      saleId: o.saleId,
      acceptedBy: o.acceptedBy ? (name.get(o.acceptedBy) ?? null) : null,
      acceptedAt: o.acceptedAt,
      cancelReason: o.cancelReason,
      items: o.items.map((i) => ({
        name: i.name,
        option: i.unitLabel,
        quantity: i.quantity,
        unitPrice: money(i.unitPrice),
        lineTotal: money(i.lineTotal),
        note: i.note,
      })),
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
    }));
  }

  async list(t: TenantContext, q: { state?: string; since?: string }) {
    const branchId = this.branch(t);
    await this.expireStale(t.organizationId, branchId);
    const rows = await this.prisma.foodOrder.findMany({
      where: {
        organizationId: t.organizationId,
        branchId,
        ...(q.state ? { state: q.state } : {}),
        ...(q.since
          ? { updatedAt: { gt: new Date(q.since) } }
          : { orderDate: new Date(`${todayInIndia()}T00:00:00Z`) }),
      },
      include: ORDER_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    return this.view(rows);
  }

  /** What the kitchen sees: orders to cook, with no prices and no customer details. */
  async kitchen(t: TenantContext, q: { since?: string }) {
    const branchId = this.branch(t);
    const rows = await this.prisma.foodOrder.findMany({
      where: {
        organizationId: t.organizationId,
        branchId,
        state: { in: ['IN_KITCHEN', 'PREPARING', 'READY'] },
        ...(q.since ? { updatedAt: { gt: new Date(q.since) } } : {}),
      },
      include: ORDER_INCLUDE,
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    return rows.map((o) => ({
      id: o.id,
      orderNumber: o.orderNo,
      table: o.table.label,
      state: o.state,
      items: o.items.map((i) => ({
        name: i.name,
        option: i.unitLabel,
        quantity: i.quantity,
        note: i.note,
      })),
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
    }));
  }

  private branch(t: TenantContext): string {
    if (!t.branchId) throw new AppException('BRANCH_REQUIRED', 'Choose a branch', 400);
    return t.branchId;
  }

  private async load(t: TenantContext, id: string) {
    const o = await this.prisma.foodOrder.findFirst({
      where: { id, organizationId: t.organizationId, branchId: this.branch(t) },
      include: ORDER_INCLUDE,
    });
    if (!o) throw notFound();
    return o;
  }

  async accept(t: TenantContext, id: string, meta: Meta) {
    const branchId = this.branch(t);
    return this.prisma.$transaction(async (tx) => {
      const hit = await tx.foodOrder.updateMany({
        where: { id, organizationId: t.organizationId, branchId, state: 'AWAITING_ACCEPT' },
        data: { state: 'IN_KITCHEN', acceptedBy: t.userId, acceptedAt: new Date() },
      });
      if (hit.count === 0) {
        const o = await tx.foodOrder.findFirst({
          where: { id, organizationId: t.organizationId, branchId },
          select: { state: true, acceptedBy: true },
        });
        if (!o) throw notFound();
        if (o.acceptedBy) {
          const who = await tx.user.findUnique({
            where: { id: o.acceptedBy },
            select: { fullName: true },
          });
          throw new AppException(
            'ORDER_ALREADY_ACCEPTED',
            'Another counter already accepted this order',
            409,
            {
              acceptedBy: who?.fullName ?? null,
            },
          );
        }
        throw new AppException(
          'ORDER_NOT_ACCEPTABLE',
          `This order is ${o.state.toLowerCase()}`,
          409,
          {
            state: o.state,
          },
        );
      }
      await this.audit.record(tx, {
        organizationId: t.organizationId,
        branchId,
        actorId: t.userId,
        action: 'food_order.accept',
        entityType: 'food_order',
        entityId: id,
        ...meta,
      });
      return (await this.view([await this.loadIn(tx, t, id)]))[0]!;
    });
  }

  private async loadIn(tx: Db, t: TenantContext, id: string) {
    return tx.foodOrder.findFirstOrThrow({
      where: { id, organizationId: t.organizationId, branchId: this.branch(t) },
      include: ORDER_INCLUDE,
    });
  }

  async cancel(t: TenantContext, id: string, reason: string, meta: Meta) {
    const branchId = this.branch(t);
    return this.prisma.$transaction(async (tx) => {
      const hit = await tx.foodOrder.updateMany({
        where: {
          id,
          organizationId: t.organizationId,
          branchId,
          state: { in: [...CANCELLABLE] },
          paymentState: 'UNPAID',
        },
        data: {
          state: 'CANCELLED',
          cancelledBy: t.userId,
          cancelledAt: new Date(),
          cancelReason: reason,
        },
      });
      if (hit.count === 0) {
        const o = await tx.foodOrder.findFirst({
          where: { id, organizationId: t.organizationId, branchId },
          select: { state: true, paymentState: true },
        });
        if (!o) throw notFound();
        if (o.paymentState !== 'UNPAID') {
          throw new AppException('ORDER_PAID', 'This order is paid. Refund it first', 409);
        }
        throw new AppException(
          'ORDER_NOT_CANCELLABLE',
          `This order is ${o.state.toLowerCase()}`,
          409,
          {
            state: o.state,
          },
        );
      }
      await this.audit.record(tx, {
        organizationId: t.organizationId,
        branchId,
        actorId: t.userId,
        action: 'food_order.cancel',
        entityType: 'food_order',
        entityId: id,
        reason,
        ...meta,
      });
      return (await this.view([await this.loadIn(tx, t, id)]))[0]!;
    });
  }

  /** Kitchen: PREPARING, READY. Counter: SERVED. One step at a time, and only from the right state. */
  async setStatus(t: TenantContext, id: string, dto: OrderStatusDto) {
    const branchId = this.branch(t);
    const perms = await this.rolePerms.get(t.roleId, { fresh: true });
    const need = dto.state === 'SERVED' ? 'order.collect' : 'kot.update';
    if (!perms.isOwner && !perms.keys.has(need)) {
      throw new AppException('FORBIDDEN', 'You may not do this', 403, { required: [need] });
    }
    const hit = await this.prisma.foodOrder.updateMany({
      where: {
        id,
        organizationId: t.organizationId,
        branchId,
        state: KITCHEN_STEPS[dto.state],
      },
      data: { state: dto.state },
    });
    if (hit.count === 0) {
      const o = await this.prisma.foodOrder.findFirst({
        where: { id, organizationId: t.organizationId, branchId },
        select: { state: true },
      });
      if (!o) throw notFound();
      throw new AppException(
        'INVALID_TRANSITION',
        `An order that is ${o.state.toLowerCase()} cannot become ${dto.state.toLowerCase()}`,
        409,
        {
          state: o.state,
        },
      );
    }
    return (await this.view([await this.load(t, id)]))[0]!;
  }

  // ---------------------------------------------------------------- paying

  /**
   * The order becomes a normal bill through SalesService.checkout. The sale uses the order's own stored key, so a
   * retry (same or new Idempotency-Key, same or another counter) can never make a second bill.
   */
  async pay(t: TenantContext, rawKey: unknown, id: string, dto: PayOrderDto, meta: Meta) {
    this.idempotency.requireKey(rawKey);
    const order = await this.load(t, id);
    if (order.paymentState === 'PAID') return (await this.view([order]))[0]!;
    if (order.payMode === 'ONLINE') {
      throw new AppException('PAY_ONLINE', 'This order is paid online by the customer', 409);
    }
    if (!(PAYABLE as readonly string[]).includes(order.state)) {
      throw new AppException(
        'ORDER_NOT_PAYABLE',
        `This order is ${order.state.toLowerCase()}`,
        409,
        {
          state: order.state,
        },
      );
    }
    const sale = await this.bill(t, order, dto.method, dto.referenceNo, meta);
    return (
      await this.view([await this.link(order.id, t.organizationId, sale.id, t.userId, meta, null)])
    )[0]!;
  }

  private async bill(
    t: TenantContext,
    order: OrderRow,
    method: PayOrderDto['method'],
    referenceNo: string | undefined,
    meta: Meta,
  ) {
    const { result } = await this.sales.checkout(
      t,
      order.payKey,
      {
        items: order.items.map((i) => ({
          productId: i.productId,
          unitId: i.unitId,
          quantity: String(i.quantity),
        })),
        payments: [{ method, amount: money(order.total), ...(referenceNo ? { referenceNo } : {}) }],
      },
      meta,
    );
    return result as { id: string };
  }

  private async link(
    orderId: string,
    organizationId: string,
    saleId: string,
    actorId: string,
    meta: Meta,
    paymentRef: string | null,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const hit = await tx.foodOrder.updateMany({
        where: { id: orderId, organizationId, paymentState: 'UNPAID' },
        data: {
          paymentState: 'PAID',
          saleId,
          paidAt: new Date(),
          ...(paymentRef ? { paymentRef, state: 'IN_KITCHEN' } : {}),
        },
      });
      if (hit.count > 0) {
        await this.audit.record(tx, {
          organizationId,
          actorId,
          action: paymentRef ? 'food_order.pay_online' : 'food_order.pay',
          entityType: 'food_order',
          entityId: orderId,
          after: { saleId },
          ...meta,
        });
      }
      return tx.foodOrder.findUniqueOrThrow({ where: { id: orderId }, include: ORDER_INCLUDE });
    });
  }

  /**
   * For Food F6 (online payment): the customer's payment is confirmed, so the order is billed and goes to the
   * kitchen. There is no staff user, so the bill is made in the name of the shop's Owner account; its payment
   * reference starts with "ONLINE:" so reports can tell these bills apart.
   */
  async markPaidOnline(orderId: string, paymentRef: string) {
    const order = await this.prisma.foodOrder.findUnique({
      where: { id: orderId },
      include: ORDER_INCLUDE,
    });
    if (!order || order.payMode !== 'ONLINE') throw notFound();
    if (order.paymentState === 'PAID') return;
    await this.expireStale(order.organizationId, order.branchId, order.id);
    const fresh = await this.prisma.foodOrder.findUniqueOrThrow({
      where: { id: orderId },
      include: ORDER_INCLUDE,
    });
    if (fresh.state !== 'AWAITING_PAYMENT') {
      throw new AppException(
        'ORDER_NOT_PAYABLE',
        `This order is ${fresh.state.toLowerCase()}`,
        409,
        {
          state: fresh.state,
        },
      );
    }
    const owner = await this.prisma.organizationMember.findFirst({
      where: {
        organizationId: order.organizationId,
        status: 'ACTIVE',
        role: { isSystem: true, name: 'Owner' },
      },
      select: { id: true, userId: true, roleId: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!owner) throw new AppException('INTERNAL_ERROR', 'The shop has no active owner', 500);
    const t: TenantContext = {
      organizationId: order.organizationId,
      branchId: order.branchId,
      memberId: owner.id,
      roleId: owner.roleId,
      userId: owner.userId,
    };
    const sale = await this.bill(t, fresh, 'UPI', `ONLINE:${paymentRef}`.slice(0, 100), {});
    await this.link(order.id, order.organizationId, sale.id, owner.userId, {}, paymentRef);
  }

  // ---------------------------------------------------------------- open / closed

  async shopOpen(t: TenantContext) {
    const shop = await this.shopInfo(this.prisma, t.organizationId);
    return { open: shop.open, switchOn: shop.switchOn };
  }

  async setShopOpen(t: TenantContext, open: boolean, meta: Meta) {
    await this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.findUniqueOrThrow({
        where: { id: t.organizationId },
        select: { settings: true },
      });
      const settings = (org.settings as Record<string, unknown> | null) ?? {};
      await tx.organization.update({
        where: { id: t.organizationId },
        data: { settings: { ...settings, foodOpen: open } },
        select: { id: true },
      });
      await this.audit.record(tx, {
        organizationId: t.organizationId,
        actorId: t.userId,
        action: 'food_order.shop_open',
        entityType: 'organization',
        entityId: t.organizationId,
        after: { open },
        ...meta,
      });
    });
    return this.shopOpen(t);
  }
}
