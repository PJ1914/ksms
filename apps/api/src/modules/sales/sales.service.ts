import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import type { TenantContext } from '../../common/auth/auth.types';
import { RolePermissionService } from '../../common/auth/role-permission.service';
import { AppException } from '../../common/errors/app.exception';
import { DomainError } from '../../common/errors/domain.error';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { DocumentNumberService } from '../../common/numbering/document-number.service';
import {
  COUNT_CAP,
  afterKeyset,
  cappedTotal,
  decodeKeyset,
  keysetPage,
} from '../../common/pagination/keyset';
import { CursorPage, Paginated } from '../../common/pagination/paginated';
import { timestampRange, todayInIndia } from '../../common/utils/dates';
import { uuidv7 } from '../../common/utils/ids';
import type { Db } from '../../database/db.types';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { AuditService } from '../audit/audit.service';
import { ProductsService, requireForSale } from '../catalog/products.service';
import { CustomerLedgerService } from '../customers/customer-ledger.service';
import { CashbookService } from '../finance/cashbook.service';
import {
  InventoryService,
  type StockContext,
  type StockResult,
} from '../inventory/inventory.service';
import { needsPrescription } from '../pharmacy/domain/mrp';
import { PharmacySaleService } from '../pharmacy/pharmacy-sale.service';
import { PharmacyService } from '../pharmacy/pharmacy.service';
import { AgriSaleService } from '../agri/agri-sale.service';
import { RecipeService } from '../food/recipe.service';
import { computeSale, effectiveUnitPrice, grossFromUnitPrice, settle } from './domain/sale-math';
import type { CreateSaleDto, PreviewSaleDto, SaleItemDto, SalesQuery } from './sales.dto';

interface Meta {
  correlationId?: string;
  ipAddress?: string;
}

const dec = (v: { toString(): string }) => new Decimal(v.toString());
const m2 = (v: { toString(): string }) => dec(v).toFixed(2);

export interface Permissions {
  isOwner: boolean;
  keys: ReadonlySet<string>;
}
/** Longest a checkout may take before it is rolled back (nothing is saved on a timeout). */
const CHECKOUT_TIMEOUT_MS = 60_000;

export const may = (p: Permissions, key: string) => p.isOwner || p.keys.has(key);

/**
 * Checkout. ONE database transaction does everything, or nothing:
 *   prices (from the catalogue) -> discounts and limits -> rounding -> stock out (inventory engine, FEFO, never
 *   below zero) -> bill number -> sale and lines with snapshots -> payments and cashbook lines -> credit on the
 *   customer's account (credit limit checked under the customer lock) -> audit.
 * The Idempotency-Key makes a retried or double-tapped checkout return the first result instead of selling twice.
 */
@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: ProductsService,
    private readonly inventory: InventoryService,
    private readonly customerLedger: CustomerLedgerService,
    private readonly cashbook: CashbookService,
    private readonly numbers: DocumentNumberService,
    private readonly idempotency: IdempotencyService,
    private readonly audit: AuditService,
    private readonly rolePerms: RolePermissionService,
    private readonly pharmacy: PharmacySaleService,
    private readonly pharmacySetup: PharmacyService,
    private readonly agriSale: AgriSaleService,
    private readonly recipes: RecipeService,
  ) {}

  async checkout(t: TenantContext, key: string, dto: CreateSaleDto, meta: Meta) {
    const branchId = branchOf(t);
    const perms = await this.rolePerms.get(t.roleId);

    return this.idempotency.execute(
      { organizationId: t.organizationId, userId: t.userId },
      key,
      'POST /sales',
      { branchId, ...dto },
      async (tx) => {
        const [org, branch] = await Promise.all([
          tx.organization.findUniqueOrThrow({
            where: { id: t.organizationId },
            select: {
              name: true,
              legalName: true,
              pan: true,
              phone: true,
              gstEnabled: true,
              defaultTaxMode: true,
              maxCashierDiscountPercent: true,
              settings: true,
            },
          }),
          tx.branch.findUniqueOrThrow({
            where: { id: branchId },
            select: {
              id: true,
              code: true,
              name: true,
              addressLine: true,
              city: true,
              state: true,
              pincode: true,
              stateCode: true,
              gstin: true,
              phone: true,
            },
          }),
        ]);

        const priced = await this.priceBill(tx, t, dto, perms, org, branch);
        const { customer, lines, figures, overrides, placeOfSupplyStateCode, interState } = priced;

        // ---- medicines: who may sell what, and the details that go on the bill
        const medicalLines = lines.filter((l) => l.price.fromBatchMrp);
        const info = await this.pharmacy.medicalInfo(
          tx,
          t.organizationId,
          medicalLines.map((l) => l.price.productId),
        );
        if (medicalLines.length > 0) {
          this.pharmacy.assertMayDispense(
            medicalLines.map((l) => info.get(l.price.productId)?.schedule ?? 'NONE'),
            (k) => may(perms, k),
            await this.pharmacy.scheduleXEnabled(tx, t.organizationId),
          );
        }

        // ---- how it is paid
        const payments = dto.payments.map((p) => ({ ...p, amount: new Decimal(p.amount) }));
        const { paid, credit } = settle(figures.total, payments);
        // Going over a customer's credit limit must be asked for explicitly AND be allowed: even the owner's
        // counter is stopped by the limit unless the bill says so (overrideCreditLimit).
        const overrideLimit = dto.overrideCreditLimit === true;
        if (overrideLimit && !may(perms, 'credit.override_limit')) {
          throw new AppException(
            'FORBIDDEN',
            'You may not sell beyond a customer credit limit',
            403,
            {
              required: ['credit.override_limit'],
            },
          );
        }
        // ---- agri shops: farmer and village, PoS receipt, harvest due date, details frozen on the bill
        const isAgri = (org.settings as { businessType?: string } | null)?.businessType === 'AGRI';
        const agri = isAgri
          ? await this.agriSale.prepare(
              tx,
              { id: t.organizationId, settings: org.settings },
              {
                productIds: lines.map((l) => l.price.productId),
                customer: customer ? { id: customer.id, village: customer.village } : null,
                credit,
                posReceiptNo: dto.posReceiptNo,
                harvestDueDate: dto.harvestDueDate,
              },
            )
          : null;

        if (credit.gt(0) && !customer) {
          throw new DomainError(
            'CREDIT_NEEDS_CUSTOMER',
            'Choose the customer to put the unpaid amount on their account',
            {
              unpaid: credit.toFixed(2),
            },
          );
        }

        // ---- stock out (inventory engine: locks, FEFO, never below zero). Lines in product order, no deadlocks.
        // Time-ordered ids: the bill keeps its lines in the order they were rung up.
        const saleId = uuidv7();
        const itemIds = lines.map(() => uuidv7());
        const stockCtx: StockContext = {
          organizationId: t.organizationId,
          branchId,
          actorId: t.userId,
        };
        // Food counters: a menu item is made to order. It is never checked against or taken from stock
        // (Food F5 will deduct its raw stock here). Every other line goes through the stock engine as before.
        const menuIds = new Set(
          (
            await tx.product.findMany({
              where: {
                id: { in: lines.map((l) => l.item.productId) },
                organizationId: t.organizationId,
                kind: 'MENU_ITEM',
              },
              select: { id: true },
            })
          ).map((p) => p.id),
        );
        const stockLineIdx = lines
          .map((_, i) => i)
          .filter((i) => !menuIds.has(lines[i]!.item.productId));
        // Food F5: the raw stock each menu line uses (its recipe). One stock call for the whole bill, so every
        // row is locked in one product order. Raw stock may go below zero here and nowhere else: a forgotten
        // purchase entry must never stop the kitchen. Movements use their own reference type, SALE_RECIPE.
        const recipeOut = await this.recipes.deductions(
          tx,
          t.organizationId,
          lines.flatMap((l, i) =>
            menuIds.has(l.item.productId)
              ? [
                  {
                    key: itemIds[i]!,
                    productId: l.item.productId,
                    unitId: l.item.unitId,
                    quantity: l.quantity,
                  },
                ]
              : [],
          ),
        );
        const allIssued = await this.inventory.issueMany(tx, stockCtx, [
          ...stockLineIdx.map((i) => ({
            productId: lines[i]!.item.productId,
            type: 'SALE' as const,
            baseQuantity: lines[i]!.price.baseQuantity,
            ...(lines[i]!.item.batchId ? { batchId: lines[i]!.item.batchId } : {}),
            reference: { type: 'SALE', id: saleId, lineId: itemIds[i]! },
          })),
          ...recipeOut.map((r) => ({
            productId: r.rawProductId,
            type: 'SALE' as const,
            baseQuantity: r.baseQuantity,
            allowNegative: true,
            reference: { type: 'SALE_RECIPE', id: saleId, lineId: r.key },
          })),
        ]);
        const issued = allIssued.slice(0, stockLineIdx.length);
        const rawIssued = allIssued.slice(stockLineIdx.length);
        const rawShort = [
          ...new Map(
            recipeOut
              .map((r, k) => ({ id: r.rawProductId, left: rawIssued[k]!.quantityOnHand }))
              .filter((x) => new Decimal(x.left).lt(0))
              .map((x) => [x.id, x] as const),
          ).values(),
        ];
        const noStock: StockResult = {
          movements: [],
          quantityOnHand: '0.000',
          averageCost: '0.0000',
          costOfGoods: '0.00',
        };
        const stock: StockResult[] = lines.map(() => noStock);
        stockLineIdx.forEach((lineIdx, k) => {
          stock[lineIdx] = issued[k]!;
        });
        // what was actually in the customer's hand: the first batch the stock engine drew from
        const usedBatchIds = [
          ...new Set(
            stock.map((s2, i) => (lines[i]!.price.fromBatchMrp ? s2.movements[0]?.batchId : null)),
          ),
        ].filter((x): x is string => !!x);
        const usedBatches = new Map(
          (usedBatchIds.length
            ? await tx.inventoryBatch.findMany({ where: { id: { in: usedBatchIds } } })
            : []
          ).map((b) => [b.id, b]),
        );
        const snapshotOf = (i: number) => {
          const l = lines[i]!;
          if (!l.price.fromBatchMrp) return null;
          const b = usedBatches.get(stock[i]!.movements[0]?.batchId ?? '');
          const d = info.get(l.price.productId);
          return {
            batchId: b?.id ?? null,
            batchNumber: b?.batchNumber ?? null,
            expiry: b?.expiryDate ? b.expiryDate.toISOString().slice(0, 10) : null,
            manufacturer:
              d?.manufacturer ?? agri?.info.get(l.price.productId)?.manufacturer ?? null,
            schedule: d?.schedule ?? 'NONE',
            genericName: d?.genericName ?? null,
          };
        };
        const licenceInfo = medicalLines.length
          ? await this.pharmacySetup.billSnapshot(tx, t.organizationId, branchId)
          : null;

        // ---- invoice & bill number (taken after stock, so refused bills waste no number)
        const invoiceType = !org.gstEnabled
          ? 'NORMAL'
          : figures.taxTotal.gt(0)
            ? 'GST'
            : 'BILL_OF_SUPPLY';
        const series = !org.gstEnabled ? 'B' : invoiceType === 'GST' ? 'INV' : 'BOS';
        const number = await this.numbers.next(
          tx,
          { organizationId: t.organizationId, branchId },
          'INVOICE',
          series,
          undefined,
          // GST documents must fit the 16-character limit of Rule 46; plain retail bills keep the long form
          org.gstEnabled ? 'compact' : 'full',
        );
        await tx.sale.create({
          data: {
            id: saleId,
            organizationId: t.organizationId,
            branchId,
            customerId: customer?.id ?? null,
            status: 'COMPLETED',
            saleNumber: number.number,
            subtotal: figures.subtotal.toFixed(2),
            discountTotal: figures.discountTotal.toFixed(2),
            taxableTotal: figures.taxableTotal.toFixed(2),
            cgstTotal: figures.cgstTotal.toFixed(2),
            sgstTotal: figures.sgstTotal.toFixed(2),
            igstTotal: figures.igstTotal.toFixed(2),
            roundOff: figures.roundOff.toFixed(2),
            total: figures.total.toFixed(2),
            paidTotal: paid.toFixed(2),
            creditAmount: credit.toFixed(2),
            taxMode: org.defaultTaxMode,
            placeOfSupplyStateCode,
            posReceiptNo: agri?.posReceiptNo ?? null,
            harvestDueDate: agri?.harvestDueDate ?? null,
            soldById: t.userId,
            items: {
              create: lines.map((l, i) => {
                const f = figures.lines[i]!;
                return {
                  id: itemIds[i]!,
                  organizationId: t.organizationId,
                  productId: l.price.productId,
                  productNameSnapshot: l.price.name,
                  skuSnapshot: l.price.sku,
                  hsnSnapshot: l.price.hsnCode,
                  unitId: l.price.unitId,
                  unitCodeSnapshot: l.price.unitCode,
                  quantity: l.quantity.toFixed(3),
                  conversionFactorSnapshot: l.price.factor.toFixed(6),
                  baseQuantity: l.price.baseQuantity.toFixed(3),
                  unitPrice: effectiveUnitPrice(f.gross, l.quantity).toFixed(2),
                  mrpSnapshot: l.price.mrp?.toFixed(2) ?? null,
                  discountAmount: f.discount.toFixed(2),
                  taxRatePercent: f.taxRatePercent.toFixed(4),
                  taxableValue: f.taxableValue.toFixed(2),
                  cgstAmount: f.cgst.toFixed(2),
                  sgstAmount: f.sgst.toFixed(2),
                  igstAmount: f.igst.toFixed(2),
                  lineTotal: f.net.toFixed(2),
                  unitCostSnapshot: stock[i]!.averageCost,
                  compositionSnapshot: agri?.info.get(l.price.productId)?.composition ?? null,
                  ...(snapshotOf(i)
                    ? {
                        batchId: snapshotOf(i)!.batchId,
                        batchNumberSnapshot: snapshotOf(i)!.batchNumber,
                        expirySnapshot: snapshotOf(i)!.expiry
                          ? new Date(`${snapshotOf(i)!.expiry}T00:00:00Z`)
                          : null,
                        manufacturerSnapshot: snapshotOf(i)!.manufacturer,
                        scheduleSnapshot: snapshotOf(i)!.schedule,
                      }
                    : {}),
                };
              }),
            },
          },
        });

        await tx.invoice.create({
          data: {
            id: uuidv7(),
            organizationId: t.organizationId,
            branchId,
            saleId,
            type: invoiceType,
            status: 'ISSUED',
            series: number.series,
            sequenceNumber: number.sequence,
            invoiceNumber: number.number,
            sellerSnapshot: {
              organizationName: org.name,
              legalName: org.legalName,
              branchName: branch.name,
              branchCode: branch.code,
              addressLine: branch.addressLine,
              city: branch.city,
              state: branch.state,
              pincode: branch.pincode,
              stateCode: branch.stateCode,
              gstin: branch.gstin,
              pan: org.pan,
              phone: branch.phone ?? org.phone,
              ...(licenceInfo ?? {}),
            },
            buyerSnapshot: customer
              ? {
                  id: customer.id,
                  name: customer.name,
                  phone: customer.phone,
                  gstin: customer.gstin,
                  stateCode: customer.stateCode,
                  addressLine: customer.addressLine,
                  ...(agri?.village ? { village: agri.village } : {}),
                }
              : Prisma.JsonNull,
            totalsSnapshot: {
              subtotal: figures.subtotal.toFixed(2),
              discountTotal: figures.discountTotal.toFixed(2),
              taxableTotal: figures.taxableTotal.toFixed(2),
              cgstTotal: figures.cgstTotal.toFixed(2),
              sgstTotal: figures.sgstTotal.toFixed(2),
              igstTotal: figures.igstTotal.toFixed(2),
              taxTotal: figures.taxTotal.toFixed(2),
              roundOff: figures.roundOff.toFixed(2),
              total: figures.total.toFixed(2),
              paidTotal: paid.toFixed(2),
              creditAmount: credit.toFixed(2),
              taxMode: org.defaultTaxMode,
              placeOfSupplyStateCode,
              interState,
              ...(agri?.posReceiptNo ? { posReceiptNo: agri.posReceiptNo } : {}),
              ...(agri?.harvestDueDate
                ? { harvestDueDate: agri.harvestDueDate.toISOString().slice(0, 10) }
                : {}),
              lines: lines.map((l, i) => {
                const f = figures.lines[i]!;
                return {
                  saleItemId: itemIds[i]!,
                  productId: l.price.productId,
                  name: l.price.name,
                  sku: l.price.sku,
                  hsn: l.price.hsnCode,
                  unitCode: l.price.unitCode,
                  quantity: l.quantity.toFixed(3),
                  unitPrice: effectiveUnitPrice(f.gross, l.quantity).toFixed(2),
                  gross: f.gross.toFixed(2),
                  discount: f.discount.toFixed(2),
                  taxMode: f.taxMode,
                  taxRatePercent: f.taxRatePercent.toFixed(4),
                  taxableValue: f.taxableValue.toFixed(2),
                  cgst: f.cgst.toFixed(2),
                  sgst: f.sgst.toFixed(2),
                  igst: f.igst.toFixed(2),
                  lineTotal: f.net.toFixed(2),
                  ...(snapshotOf(i)
                    ? {
                        batchNumber: snapshotOf(i)!.batchNumber,
                        expiry: snapshotOf(i)!.expiry,
                        manufacturer: snapshotOf(i)!.manufacturer,
                        mrp: l.price.mrp?.toFixed(2) ?? null,
                      }
                    : {}),
                  ...(agri?.info.get(l.price.productId)?.composition
                    ? { composition: agri.info.get(l.price.productId)!.composition }
                    : {}),
                };
              }),
            },
          },
        });

        // ---- prescription and registers, in the same transaction as the bill
        if (medicalLines.length > 0) {
          await this.pharmacy.recordSale(
            tx,
            { organizationId: t.organizationId, branchId, actorId: t.userId },
            { id: saleId, saleNumber: number.number, date: todayInIndia() },
            lines.flatMap((l, i) => {
              const snap = snapshotOf(i);
              if (!snap) return [];
              return [
                {
                  itemId: itemIds[i]!,
                  productId: l.price.productId,
                  name: l.price.name,
                  baseQuantity: l.price.baseQuantity,
                  batchId: snap.batchId,
                  schedule: snap.schedule,
                  genericName: snap.genericName,
                  manufacturer: snap.manufacturer,
                  batchNumber: snap.batchNumber,
                  expiry: snap.expiry,
                },
              ];
            }),
            dto.prescription,
          );
        }

        // ---- money received now: one payment per method, each with its cashbook line
        for (const p of payments) {
          const paymentId = uuidv7();
          await tx.payment.create({
            data: {
              id: paymentId,
              organizationId: t.organizationId,
              branchId,
              direction: 'IN',
              purpose: 'SALE',
              method: p.method,
              amount: p.amount.toFixed(2),
              customerId: customer?.id ?? null,
              referenceNo: p.referenceNo,
              recordedById: t.userId,
            },
          });
          await tx.salePayment.create({
            data: {
              organizationId: t.organizationId,
              saleId,
              paymentId,
              amount: p.amount.toFixed(2),
            },
          });
          await this.cashbook.record(tx, {
            organizationId: t.organizationId,
            branchId,
            actorId: t.userId,
            kind: 'SALE_RECEIPT',
            method: p.method,
            amount: p.amount,
            paymentId,
            referenceType: 'SALE',
            referenceId: saleId,
            description: `Bill ${number.number}`,
          });
        }

        // ---- the unpaid part goes on the customer's account (customer lock LAST; credit limit checked under it)
        if (credit.gt(0)) {
          await this.customerLedger.post(tx, {
            organizationId: t.organizationId,
            branchId,
            customerId: customer!.id,
            actorId: t.userId,
            type: 'CREDIT_SALE',
            amount: credit,
            referenceType: 'SALE',
            referenceId: saleId,
            description: `Bill ${number.number}`,
            creditCheck: { mayExceedLimit: overrideLimit },
          });
        }

        if (dto.heldBillId) {
          await tx.heldBill.updateMany({
            where: {
              id: dto.heldBillId,
              organizationId: t.organizationId,
              branchId,
              deletedAt: null,
            },
            data: { deletedAt: new Date() },
          });
        }

        await this.audit.record(tx, {
          organizationId: t.organizationId,
          branchId,
          actorId: t.userId,
          action: 'sale.create',
          entityType: 'sale',
          entityId: saleId,
          after: {
            number: number.number,
            total: figures.total.toFixed(2),
            paid: paid.toFixed(2),
            credit: credit.toFixed(2),
            discount: figures.discountTotal.toFixed(2),
            lines: lines.length,
            ...(overrideLimit ? { creditLimitOverride: true } : {}),
            ...(overrides.length ? { priceOverrides: overrides } : {}),
          },
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
        });
        const view = await this.view(tx, t.organizationId, saleId);
        if (rawShort.length === 0) return view;
        // Selling went through; tell the counter which raw items are now below zero.
        const names = await tx.product.findMany({
          where: { id: { in: rawShort.map((x) => x.id) } },
          select: { id: true, name: true },
        });
        const nameOf = new Map(names.map((n) => [n.id, n.name]));
        return {
          ...view,
          rawStockWarnings: rawShort.map((x) => ({
            productId: x.id,
            name: nameOf.get(x.id) ?? '',
            onHand: x.left,
            message: `${nameOf.get(x.id) ?? 'A raw item'} went below zero. Did you enter today's purchase?`,
          })),
        };
      },
      // A bill is about 15 database calls per line, so a long bill on a slow link needs more than the usual 20 seconds.
      { timeoutMs: CHECKOUT_TIMEOUT_MS },
    );
  }

  /**
   * The cart as the counter should show it: every figure comes from the same code as checkout (catalogue prices,
   * discounts and their limits, rounding), but nothing is saved and no stock moves. Stock and credit-limit
   * problems are reported as warnings so the screen can say so before the customer pays.
   */
  async preview(t: TenantContext, dto: PreviewSaleDto) {
    const branchId = branchOf(t);
    const perms = await this.rolePerms.get(t.roleId);
    const [org, branch] = await Promise.all([
      this.prisma.organization.findUniqueOrThrow({
        where: { id: t.organizationId },
        select: { gstEnabled: true, defaultTaxMode: true, maxCashierDiscountPercent: true },
      }),
      this.prisma.branch.findUniqueOrThrow({
        where: { id: branchId },
        select: { stateCode: true, gstin: true },
      }),
    ]);
    const { customer, lines, figures, placeOfSupplyStateCode, interState } = await this.priceBill(
      this.prisma,
      t,
      dto,
      perms,
      org,
      branch,
    );
    const payments = (dto.payments ?? []).map((p) => ({ ...p, amount: new Decimal(p.amount) }));
    const { paid, credit } = settle(figures.total, payments);

    // stock: total wanted per product against what is on the shelf (an early warning, not a guarantee)
    const wanted = new Map<string, Decimal>();
    for (const l of lines) {
      wanted.set(
        l.price.productId,
        (wanted.get(l.price.productId) ?? new Decimal(0)).plus(l.price.baseQuantity),
      );
    }
    const balances = await this.prisma.inventoryBalance.findMany({
      where: { branchId, productId: { in: [...wanted.keys()] } },
      select: { productId: true, quantityOnHand: true, reservedQty: true },
    });
    const have = new Map(
      balances.map((b) => [b.productId, dec(b.quantityOnHand).minus(dec(b.reservedQty))]),
    );
    const stockWarnings = [...wanted.entries()]
      .map(([productId, requested]) => ({
        productId,
        requested,
        available: have.get(productId) ?? new Decimal(0),
      }))
      .filter((w) => w.requested.gt(w.available))
      .map((w) => ({
        productId: w.productId,
        requestedBaseQuantity: w.requested.toFixed(3),
        availableBaseQuantity: Decimal.max(w.available, 0).toFixed(3),
      }));

    let creditWarning: { creditLimit: string; balance: string; available: string } | null = null;
    if (customer && credit.gt(0)) {
      const c = await this.prisma.customer.findUniqueOrThrow({
        where: { id: customer.id },
        select: { creditLimit: true, balance: true },
      });
      if (c.creditLimit !== null && dec(c.balance).plus(credit).gt(dec(c.creditLimit))) {
        creditWarning = {
          creditLimit: m2(c.creditLimit),
          balance: m2(c.balance),
          available: Decimal.max(dec(c.creditLimit).minus(dec(c.balance)), 0).toFixed(2),
        };
      }
    }

    // medicines: the batch each line sells from, and which medicines need a prescription on this bill
    const batchIds = [...new Set(lines.map((l) => l.batchId).filter((b): b is string => !!b))];
    const medicineIds = [
      ...new Set(lines.filter((l) => l.price.fromBatchMrp).map((l) => l.price.productId)),
    ];
    const [batchRows, drugRows] = await Promise.all([
      batchIds.length
        ? this.prisma.inventoryBatch.findMany({
            where: { id: { in: batchIds }, organizationId: t.organizationId },
            select: { id: true, batchNumber: true, expiryDate: true },
          })
        : [],
      medicineIds.length
        ? this.prisma.productDrugDetails.findMany({
            where: { productId: { in: medicineIds }, organizationId: t.organizationId },
            select: { productId: true, schedule: true },
          })
        : [],
    ]);
    const batchOf = new Map(batchRows.map((b) => [b.id, b]));
    const scheduleOf = new Map(drugRows.map((d) => [d.productId, d.schedule]));
    const prescriptionFor = [
      ...new Set(
        lines
          .filter((l) => needsPrescription(scheduleOf.get(l.price.productId)))
          .map((l) => l.price.name),
      ),
    ];

    return {
      customer,
      /** Medicines on this bill that need the doctor and patient details (empty when none). */
      prescriptionRequiredFor: prescriptionFor,
      lines: lines.map((l, i) => {
        const f = figures.lines[i]!;
        const b = l.batchId ? batchOf.get(l.batchId) : undefined;
        return {
          /** Which line of the request this bill line came from (a medicine can be split by batch). */
          sourceIndex: l.item.sourceIndex,
          /** Medicines: MRP of one unit sold, the batch and its expiry, and the schedule. */
          mrp: l.price.fromBatchMrp && l.price.mrp ? l.price.mrp.toFixed(2) : null,
          batch: b
            ? {
                id: b.id,
                batchNumber: b.batchNumber,
                expiryDate: b.expiryDate ? b.expiryDate.toISOString().slice(0, 10) : null,
              }
            : null,
          schedule: scheduleOf.get(l.price.productId) ?? null,
          productId: l.price.productId,
          name: l.price.name,
          unitId: l.price.unitId,
          unitCode: l.price.unitCode,
          quantity: l.quantity.toFixed(3),
          baseQuantity: l.price.baseQuantity.toFixed(3),
          unitPrice: effectiveUnitPrice(f.gross, l.quantity).toFixed(2),
          priceSource: l.price.priceSource,
          gross: f.gross.toFixed(2),
          discount: f.discount.toFixed(2),
          taxRatePercent: f.taxRatePercent.toFixed(4),
          taxableValue: f.taxableValue.toFixed(2),
          cgst: f.cgst.toFixed(2),
          sgst: f.sgst.toFixed(2),
          igst: f.igst.toFixed(2),
          tax: f.tax.toFixed(2),
          net: f.net.toFixed(2),
        };
      }),
      subtotal: figures.subtotal.toFixed(2),
      discountTotal: figures.discountTotal.toFixed(2),
      taxableTotal: figures.taxableTotal.toFixed(2),
      cgstTotal: figures.cgstTotal.toFixed(2),
      sgstTotal: figures.sgstTotal.toFixed(2),
      igstTotal: figures.igstTotal.toFixed(2),
      taxTotal: figures.taxTotal.toFixed(2),
      roundOff: figures.roundOff.toFixed(2),
      total: figures.total.toFixed(2),
      paid: paid.toFixed(2),
      credit: credit.toFixed(2),
      placeOfSupplyStateCode,
      interState,
      warnings: { stock: stockWarnings, creditLimit: creditWarning },
    };
  }

  /**
   * Prices a bill exactly as checkout does: the customer, every line from the catalogue (or an allowed typed price),
   * the discounts and their limits, GST (when enabled) and the rounded total. Read-only, so the preview can use it too.
   */
  private async priceBill(
    db: Db,
    t: TenantContext,
    dto: {
      customerId?: string;
      items: SaleItemDto[];
      billDiscount?: string;
      placeOfSupplyStateCode?: string;
    },
    perms: Permissions,
    org: {
      gstEnabled: boolean;
      defaultTaxMode: 'INCLUSIVE' | 'EXCLUSIVE';
      maxCashierDiscountPercent: { toString(): string };
    },
    branch: { stateCode: string | null; gstin: string | null },
  ) {
    if (org.gstEnabled && (!branch.gstin || !branch.stateCode)) {
      throw new DomainError(
        'BRANCH_GST_INCOMPLETE',
        'Set the branch GSTIN and 2-digit state code before billing with GST enabled',
      );
    }

    let customer: {
      id: string;
      name: string;
      phone: string | null;
      gstin: string | null;
      stateCode: string | null;
      addressLine: string | null;
      village: string | null;
    } | null = null;
    if (dto.customerId) {
      customer = await db.customer.findFirst({
        where: { id: dto.customerId, organizationId: t.organizationId, deletedAt: null },
        select: {
          id: true,
          name: true,
          phone: true,
          gstin: true,
          stateCode: true,
          addressLine: true,
          village: true,
        },
      });
      if (!customer) throw new AppException('CUSTOMER_NOT_FOUND', 'Customer not found', 404);
    }

    // ---- price every line from the catalogue (or an allowed typed price)
    const overrides: { line: number; catalogue: string; typed: string }[] = [];
    const lines = [];
    // One query for every product on the bill, then each line is priced from memory (FIXES F8).
    const products = await this.catalog.loadForSale(
      db,
      t.organizationId,
      dto.items.map((i) => i.productId),
    );
    // medicines that would draw from batches with different MRPs become one bill line per batch
    const billItems = await this.pharmacy.splitByBatch(
      db,
      { organizationId: t.organizationId, branchId: branchOf(t) },
      dto.items,
      (productId, unitId) => {
        const p = products.get(productId);
        if (!p || p.priceSource !== 'BATCH_MRP') return null;
        const c = p.conversions.find((x) => x.unitId === unitId);
        return c ? dec(c.factorToBase) : null;
      },
    );
    for (const [index, item] of billItems.entries()) {
      const quantity = new Decimal(item.quantity);
      let price = this.catalog.priceLine(
        requireForSale(products, item.productId),
        item.unitId,
        quantity,
      );
      let gross = price.amount;
      let batchId: string | null = null;
      if (price.fromBatchMrp) {
        // Medicine: price from the batch MRP (pro-rata, rounded down, less the default discount). Never above MRP.
        const pricing = await this.pharmacy.priceBatches(
          db,
          { organizationId: t.organizationId, branchId: branchOf(t) },
          price.productId,
          price.name,
          price.baseQuantity,
          item.batchId,
        );
        batchId = item.batchId ?? pricing.batchId;
        let typed: Decimal | null = null;
        if (item.unitPrice !== undefined) {
          if (!may(perms, 'price.override')) {
            throw new AppException('FORBIDDEN', 'You may not change the selling price', 403, {
              required: ['price.override'],
            });
          }
          typed = grossFromUnitPrice(quantity, new Decimal(item.unitPrice));
        }
        const r = this.pharmacy.priceLine(
          pricing,
          price.baseQuantity,
          price.defaultDiscountPercent,
          typed,
        );
        gross = r.price;
        price = { ...price, mrp: r.atMrp.div(quantity).toDecimalPlaces(2, Decimal.ROUND_DOWN) };
        if (typed)
          overrides.push({
            line: index + 1,
            catalogue: r.atMrp.toFixed(2),
            typed: typed.toFixed(2),
          });
      } else if (item.batchId) {
        throw new DomainError('BATCH_NOT_FOR_THIS_PRODUCT', `${price.name} is not sold by batch`);
      } else if (item.unitPrice !== undefined) {
        if (!may(perms, 'price.override')) {
          throw new AppException('FORBIDDEN', 'You may not change the selling price', 403, {
            required: ['price.override'],
          });
        }
        gross = grossFromUnitPrice(quantity, new Decimal(item.unitPrice));
        overrides.push({
          line: index + 1,
          catalogue: price.amount.toFixed(2),
          typed: gross.toFixed(2),
        });
      }
      if (org.gstEnabled && price.isTaxable && price.gstRatePercent === null) {
        // never bill a taxable product at 0% because its rate was left empty
        throw new DomainError(
          'PRODUCT_GST_RATE_MISSING',
          `${price.name} is marked taxable but has no GST rate. Set its GST rate first`,
          { line: index + 1, productId: price.productId },
        );
      }
      const taxRatePercent =
        org.gstEnabled && price.isTaxable
          ? (price.gstRatePercent ?? new Decimal(0))
          : new Decimal(0);
      const taxMode = price.taxMode ?? org.defaultTaxMode;
      lines.push({
        item,
        quantity,
        price,
        batchId,
        gross,
        lineDiscount: new Decimal(item.discount ?? 0),
        taxRatePercent,
        taxMode,
      });
    }

    // ---- place of supply & intra/inter-state GST
    const customerStateFromGstin = customer?.gstin ? customer.gstin.slice(0, 2) : null;
    const placeOfSupplyStateCode =
      dto.placeOfSupplyStateCode ??
      customer?.stateCode ??
      customerStateFromGstin ??
      branch.stateCode ??
      null;
    const interState = Boolean(
      org.gstEnabled &&
      branch.stateCode &&
      placeOfSupplyStateCode &&
      placeOfSupplyStateCode !== branch.stateCode,
    );

    // ---- discounts and their limit
    const billDiscount = new Decimal(dto.billDiscount ?? 0);
    const anyDiscount = billDiscount.gt(0) || lines.some((l) => l.lineDiscount.gt(0));
    if (anyDiscount && !may(perms, 'discount.apply')) {
      throw new AppException('FORBIDDEN', 'You may not give discounts', 403, {
        required: ['discount.apply'],
      });
    }
    const figures = computeSale(
      lines.map((l) => ({
        gross: l.gross,
        lineDiscount: l.lineDiscount,
        taxRatePercent: l.taxRatePercent,
        taxMode: l.taxMode,
      })),
      billDiscount,
      { gstEnabled: org.gstEnabled, interState },
    );
    const limit = dec(org.maxCashierDiscountPercent);
    if (figures.discountPercent.gt(limit) && !may(perms, 'discount.override_limit')) {
      throw new AppException(
        'DISCOUNT_LIMIT_EXCEEDED',
        `Discounts above ${limit.toFixed(2)}% need a manager`,
        403,
        {
          limitPercent: limit.toFixed(2),
          requestedPercent: figures.discountPercent
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
            .toFixed(2),
          required: ['discount.override_limit'],
        },
      );
    }

    return { customer, lines, figures, overrides, placeOfSupplyStateCode, interState };
  }

  async get(t: TenantContext, id: string) {
    return this.view(this.prisma, t.organizationId, id, branchOf(t));
  }

  async list(t: TenantContext, q: SalesQuery) {
    const branchId = branchOf(t);
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 25;
    const where: Prisma.SaleWhereInput = {
      organizationId: t.organizationId,
      branchId,
      ...(q.status ? { status: q.status } : {}),
      ...(q.customerId ? { customerId: q.customerId } : {}),
      ...(q.q ? { saleNumber: { contains: q.q, mode: 'insensitive' } } : {}),
      ...(q.from || q.to ? { soldAt: timestampRange(q.from, q.to) } : {}),
    };
    const orderBy: Prisma.SaleOrderByWithRelationInput[] = [{ soldAt: 'desc' }, { id: 'desc' }];
    const include = {
      customer: { select: { id: true, name: true, phone: true } },
      _count: { select: { items: true } },
    } satisfies Prisma.SaleInclude;
    const listItem = (s: Prisma.SaleGetPayload<{ include: typeof include }>) => ({
      id: s.id,
      saleNumber: s.saleNumber,
      status: s.status,
      soldAt: s.soldAt,
      customer: s.customer,
      lines: s._count.items,
      total: m2(s.total),
      paidTotal: m2(s.paidTotal),
      creditAmount: m2(s.creditAmount),
      returnedTotal: m2(s.returnedTotal),
    });

    // Keyset mode (FIXES F12): newest first, no OFFSET, no count.
    if (q.paging === 'cursor' || q.cursor) {
      const after = q.cursor ? afterKeyset('soldAt', 'desc', 'desc', decodeKeyset(q.cursor)) : {};
      const rows = await this.prisma.sale.findMany({
        where: { AND: [where, after] },
        orderBy,
        take: pageSize + 1,
        include,
      });
      const kp = keysetPage(rows, pageSize, (s) => s.soldAt);
      return new CursorPage(kp.rows.map(listItem), kp.meta);
    }

    const [rows, total] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include,
      }),
      this.prisma.sale.count({ where, take: COUNT_CAP + 1 }),
    ]);
    return new Paginated(rows.map(listItem), { page, pageSize, ...cappedTotal(total) });
  }

  /** The bill as stored. Purchase cost is NOT shown here (it belongs to reports). */
  async view(db: Db, organizationId: string, id: string, branchId?: string) {
    const s = await db.sale.findFirst({
      where: { id, organizationId, ...(branchId ? { branchId } : {}) },
      include: {
        items: { orderBy: { id: 'asc' } },
        customer: {
          select: {
            id: true,
            name: true,
            phone: true,
            gstin: true,
            stateCode: true,
            village: true,
          },
        },
        soldBy: { select: { id: true, fullName: true } },
        payments: { include: { payment: true }, orderBy: { createdAt: 'asc' } },
        invoice: {
          select: {
            id: true,
            invoiceNumber: true,
            type: true,
            status: true,
            series: true,
            sequenceNumber: true,
            issuedAt: true,
            sellerSnapshot: true,
          },
        },
      },
    });
    if (!s) throw new AppException('SALE_NOT_FOUND', 'Sale not found', 404);
    // Medical shops: the licences frozen on the bill and the prescription particulars (null for kirana bills).
    const { sellerSnapshot, ...invoice } = s.invoice ?? { sellerSnapshot: null };
    const seller = sellerSnapshot as {
      licences?: { form: string; number: string; validUntil: string | null }[];
      pharmacist?: { name: string; registrationNo: string } | null;
    } | null;
    const rx = await db.prescription.findUnique({ where: { saleId: s.id } });
    const pharmacy =
      seller?.licences?.length || seller?.pharmacist || rx
        ? {
            licences: seller?.licences ?? [],
            pharmacist: seller?.pharmacist ?? null,
            prescription: rx
              ? {
                  prescriberName: rx.prescriberName,
                  prescriberRegNo: rx.prescriberRegNo,
                  patientName: rx.patientName,
                  patientAddress: rx.patientAddress,
                  prescriptionDate: rx.prescriptionDate.toISOString().slice(0, 10),
                }
              : null,
          }
        : null;
    const cgstTotal = dec(s.cgstTotal);
    const sgstTotal = dec(s.sgstTotal);
    const igstTotal = dec(s.igstTotal);
    const taxTotal = cgstTotal.plus(sgstTotal).plus(igstTotal);
    return {
      id: s.id,
      saleNumber: s.saleNumber,
      status: s.status,
      soldAt: s.soldAt,
      soldBy: s.soldBy,
      customer: s.customer,
      invoice: s.invoice ? invoice : null,
      pharmacy,
      posReceiptNo: s.posReceiptNo,
      harvestDueDate: s.harvestDueDate ? s.harvestDueDate.toISOString().slice(0, 10) : null,
      taxMode: s.taxMode,
      placeOfSupplyStateCode: s.placeOfSupplyStateCode,
      subtotal: m2(s.subtotal),
      discountTotal: m2(s.discountTotal),
      taxableTotal: m2(s.taxableTotal),
      cgstTotal: cgstTotal.toFixed(2),
      sgstTotal: sgstTotal.toFixed(2),
      igstTotal: igstTotal.toFixed(2),
      taxTotal: taxTotal.toFixed(2),
      roundOff: m2(s.roundOff),
      total: m2(s.total),
      paidTotal: m2(s.paidTotal),
      creditAmount: m2(s.creditAmount),
      returnedTotal: m2(s.returnedTotal),
      refundedTotal: m2(s.refundedTotal),
      cancelledAt: s.cancelledAt,
      cancelReason: s.cancelReason,
      items: s.items.map((i) => ({
        id: i.id,
        productId: i.productId,
        name: i.productNameSnapshot,
        sku: i.skuSnapshot,
        hsn: i.hsnSnapshot,
        unitId: i.unitId,
        unitCode: i.unitCodeSnapshot,
        quantity: dec(i.quantity).toFixed(3),
        baseQuantity: dec(i.baseQuantity).toFixed(3),
        unitPrice: m2(i.unitPrice),
        mrp: i.mrpSnapshot === null ? null : m2(i.mrpSnapshot),
        discountAmount: m2(i.discountAmount),
        taxRatePercent: dec(i.taxRatePercent).toFixed(4),
        taxableValue: m2(i.taxableValue),
        cgstAmount: m2(i.cgstAmount),
        sgstAmount: m2(i.sgstAmount),
        igstAmount: m2(i.igstAmount),
        taxAmount: dec(i.cgstAmount).plus(dec(i.sgstAmount)).plus(dec(i.igstAmount)).toFixed(2),
        lineTotal: m2(i.lineTotal),
        returnedBaseQuantity: dec(i.returnedBaseQuantity).toFixed(3),
        returnedAmount: m2(i.returnedAmount),
        batchNumber: i.batchNumberSnapshot,
        expiry: i.expirySnapshot ? i.expirySnapshot.toISOString().slice(0, 10) : null,
        manufacturer: i.manufacturerSnapshot,
        schedule: i.scheduleSnapshot,
        composition: i.compositionSnapshot,
      })),
      payments: s.payments.map((x) => ({
        paymentId: x.paymentId,
        method: x.payment.method,
        amount: m2(x.amount),
        status: x.payment.status,
        referenceNo: x.payment.referenceNo,
      })),
    };
  }
}

export function branchOf(t: TenantContext): string {
  if (!t.branchId) throw new AppException('BRANCH_REQUIRED', 'x-branch-id header is required', 400);
  return t.branchId;
}
