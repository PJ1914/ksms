import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import Decimal from 'decimal.js';
import type { TenantContext } from '../../common/auth/auth.types';
import { RolePermissionService } from '../../common/auth/role-permission.service';
import { AppException } from '../../common/errors/app.exception';
import { DomainError } from '../../common/errors/domain.error';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import type { Prisma } from '../../generated/prisma/client';
import { AuditService } from '../audit/audit.service';
import { toBaseQuantity } from '../catalog/domain/units';
import { ProductsService } from '../catalog/products.service';
import { COST_SCALE } from './domain/stock';
import type { CostCorrectionDto, OpeningStockDto, StockAdjustmentDto } from './inventory.dto';
import { InventoryService, type StockContext } from './inventory.service';

type Tx = Prisma.TransactionClient;
interface Meta {
  correlationId?: string;
  ipAddress?: string;
}

const MUST_REMOVE = new Set(['DAMAGE', 'EXPIRY', 'LOSS']);
const MUST_ADD = new Set(['FOUND', 'RECEIVED']);

/**
 * User-initiated stock changes: opening stock and adjustments (damage, expiry, loss, found, count corrections).
 * Every request needs an Idempotency-Key so a retried request can never be applied twice.
 */
@Injectable()
export class StockAdjustmentsService {
  constructor(
    private readonly inventory: InventoryService,
    private readonly catalog: ProductsService,
    private readonly idempotency: IdempotencyService,
    private readonly audit: AuditService,
    private readonly rolePerms: RolePermissionService,
  ) {}

  async openingStock(t: TenantContext, key: string, dto: OpeningStockDto, meta: Meta) {
    const ctx = this.ctx(t);
    return this.idempotency.execute(
      { organizationId: t.organizationId, userId: t.userId },
      key,
      'POST /inventory/opening-stock',
      { branchId: ctx.branchId, ...dto },
      async (tx) => {
        const { baseQuantity, baseCost, product, factor } = await this.convert(
          tx,
          t,
          dto.productId,
          dto.unitId,
          new Decimal(dto.quantity),
          dto.unitCost,
          dto.priceUnitId,
        );
        const pricing = this.batchPricing(
          product,
          factor,
          dto.mrp,
          dto.manufacturedOn,
          dto.batchId,
        );

        // Opening stock is for setting up; once real activity exists, use an adjustment instead.
        const activity = await tx.stockMovement.count({
          where: {
            organizationId: t.organizationId,
            branchId: ctx.branchId,
            productId: dto.productId,
            type: { not: 'OPENING' },
          },
        });
        if (activity > 0) {
          throw new AppException(
            'OPENING_STOCK_LOCKED',
            'This product already has stock activity in this branch; use a stock adjustment',
            409,
          );
        }

        await this.assertBuyingCost(tx, t, product, baseCost, true);
        await this.assertSupplier(tx, t, dto.supplierId);
        const referenceId = randomUUID();
        const result = await this.inventory.receive(tx, ctx, {
          productId: dto.productId,
          type: 'OPENING',
          baseQuantity,
          unitCost: baseCost,
          batch: {
            batchId: dto.batchId,
            batchNumber: dto.batchNumber,
            expiryDate: dto.expiryDate,
            ...pricing,
          },
          reference: { type: 'OPENING_STOCK', id: referenceId },
        });
        await this.noteSupplier(
          tx,
          t,
          ctx,
          dto.supplierId,
          product.id,
          result.movements[0]!.id,
          baseQuantity,
        );
        const view = {
          referenceId,
          productId: product.id,
          baseUnitCode: product.baseUnitCode,
          baseQuantity: baseQuantity.toFixed(3),
          ...result,
        };
        await this.audit.record(tx, {
          organizationId: t.organizationId,
          branchId: ctx.branchId,
          actorId: t.userId,
          action: 'stock.opening',
          entityType: 'product',
          entityId: product.id,
          after: view as unknown as Prisma.InputJsonValue,
          ...meta,
        });
        return view;
      },
    );
  }

  async adjust(t: TenantContext, key: string, dto: StockAdjustmentDto, meta: Meta) {
    const ctx = this.ctx(t);
    const signed = new Decimal(dto.quantity);
    if (signed.isZero()) throw new DomainError('QUANTITY_INVALID', 'Quantity must not be zero');
    if (MUST_REMOVE.has(dto.reason) && signed.gt(0))
      throw new DomainError(
        'ADJUSTMENT_DIRECTION',
        `${dto.reason} must remove stock (use a negative quantity)`,
      );
    if (MUST_ADD.has(dto.reason) && signed.lt(0))
      throw new DomainError(
        'ADJUSTMENT_DIRECTION',
        'FOUND must add stock (use a positive quantity)',
      );

    if (dto.reason === 'RECEIVED' && !(dto.unitCost && new Decimal(dto.unitCost).gt(0)))
      throw new DomainError(
        'UNIT_COST_REQUIRED',
        'Enter the buying price of the new stock (more than ₹0)',
      );
    if (dto.supplierId && signed.lt(0))
      throw new DomainError(
        'SUPPLIER_NOT_ALLOWED',
        'A supplier can only be noted when adding stock',
      );
    if (dto.allowNegative) await this.assertNegativeOverrideAllowed(t, dto);

    return this.idempotency.execute(
      { organizationId: t.organizationId, userId: t.userId },
      key,
      'POST /inventory/adjustments',
      { branchId: ctx.branchId, ...dto },
      async (tx) => {
        if (dto.allowNegative) {
          const org = await tx.organization.findUniqueOrThrow({
            where: { id: t.organizationId },
            select: { allowNegativeStock: true },
          });
          if (!org.allowNegativeStock) {
            throw new DomainError(
              'NEGATIVE_STOCK_DISABLED',
              'Negative stock is switched off for this shop (Settings)',
            );
          }
        }
        await this.assertSupplier(tx, t, dto.supplierId);
        const { baseQuantity, baseCost, product, factor } = await this.convert(
          tx,
          t,
          dto.productId,
          dto.unitId,
          signed.abs(),
          dto.unitCost,
          dto.priceUnitId,
        );
        if (signed.gt(0) && dto.unitCost !== undefined)
          await this.assertBuyingCost(tx, t, product, baseCost, dto.reason === 'RECEIVED');
        const adjustmentId = randomUUID();
        const reference = { type: 'ADJUSTMENT', id: adjustmentId };
        const tracked = product.trackBatch || product.trackExpiry;

        let result;
        if (signed.lt(0)) {
          if (tracked && !dto.batchId)
            throw new DomainError('BATCH_REQUIRED', 'Choose which batch is being removed');
          if (dto.batchNumber || dto.expiryDate)
            throw new DomainError(
              'BATCH_INPUT_INVALID',
              'Use batchId to remove stock from a batch',
            );
          result = await this.inventory.issue(tx, ctx, {
            productId: dto.productId,
            type:
              dto.reason === 'DAMAGE'
                ? 'DAMAGE'
                : dto.reason === 'EXPIRY'
                  ? 'EXPIRY'
                  : 'ADJUSTMENT_OUT',
            baseQuantity,
            batchId: dto.batchId,
            reference,
            reason: dto.notes ?? dto.reason,
            allowNegative: dto.allowNegative === true,
          });
        } else {
          result = await this.inventory.receive(tx, ctx, {
            productId: dto.productId,
            type: 'ADJUSTMENT_IN',
            baseQuantity,
            unitCost: dto.unitCost === undefined ? null : baseCost,
            batch: {
              batchId: dto.batchId,
              batchNumber: dto.batchNumber,
              expiryDate: dto.expiryDate,
              ...this.batchPricing(product, factor, dto.mrp, dto.manufacturedOn, dto.batchId),
            },
            reference,
            reason: dto.notes ?? dto.reason,
          });
        }

        const signedBase = signed.lt(0) ? baseQuantity.negated() : baseQuantity;
        await tx.stockAdjustment.create({
          data: {
            id: adjustmentId,
            organizationId: t.organizationId,
            branchId: ctx.branchId,
            productId: dto.productId,
            batchId: result.movements[0]!.batchId,
            reason: dto.reason,
            quantity: signedBase.toFixed(3),
            notes: dto.notes,
            movementId: result.movements[0]!.id,
            createdById: t.userId,
          },
        });

        if (signed.gt(0))
          await this.noteSupplier(
            tx,
            t,
            ctx,
            dto.supplierId,
            product.id,
            result.movements[0]!.id,
            baseQuantity,
          );
        const view = {
          id: adjustmentId,
          productId: product.id,
          reason: dto.reason,
          baseQuantity: signedBase.toFixed(3),
          baseUnitCode: product.baseUnitCode,
          notes: dto.notes ?? null,
          ...result,
        };
        await this.audit.record(tx, {
          organizationId: t.organizationId,
          branchId: ctx.branchId,
          actorId: t.userId,
          action: dto.allowNegative ? 'stock.adjust.negative_override' : 'stock.adjust',
          entityType: 'stock_adjustment',
          entityId: adjustmentId,
          after: view as unknown as Prisma.InputJsonValue,
          reason: dto.notes,
          ...meta,
        });
        return view;
      },
    );
  }

  /** Correct the average buying cost of the stock on hand (for stock entered at ₹0 or a wrong price). */
  async correctCost(t: TenantContext, key: string, dto: CostCorrectionDto, meta: Meta) {
    const ctx = this.ctx(t);
    return this.idempotency.execute(
      { organizationId: t.organizationId, userId: t.userId },
      key,
      'POST /inventory/cost-corrections',
      { branchId: ctx.branchId, ...dto },
      async (tx) => {
        const rules = await this.catalog.stockRules(tx, t.organizationId, dto.productId);
        const { baseCost, product } = await this.convert(
          tx,
          t,
          dto.productId,
          dto.unitId ?? rules.baseUnitId,
          new Decimal(1),
          dto.unitCost,
        );
        await this.assertBuyingCost(tx, t, product, baseCost, true);
        const { before, onHand } = await this.inventory.correctAverageCost(
          tx,
          ctx,
          product.id,
          baseCost,
        );
        const correction = await tx.stockCostCorrection.create({
          data: {
            organizationId: t.organizationId,
            branchId: ctx.branchId,
            productId: product.id,
            oldAverageCost: before.toFixed(4),
            newAverageCost: baseCost.toFixed(4),
            quantityOnHand: onHand.toFixed(3),
            createdById: t.userId,
          },
          select: { id: true },
        });
        const view = {
          id: correction.id,
          productId: product.id,
          baseUnitCode: product.baseUnitCode,
          oldAverageCost: before.toFixed(4),
          averageCost: baseCost.toFixed(4),
          quantityOnHand: onHand.toFixed(3),
        };
        await this.audit.record(tx, {
          organizationId: t.organizationId,
          branchId: ctx.branchId,
          actorId: t.userId,
          action: 'stock.cost_correction',
          entityType: 'product',
          entityId: product.id,
          before: { averageCost: before.toFixed(4) } as Prisma.InputJsonValue,
          after: view as unknown as Prisma.InputJsonValue,
          ...meta,
        });
        return view;
      },
    );
  }

  /**
   * A buying price must not be above what the product sells for (compared per base unit against the cheapest
   * active selling price, so a bag's cost is compared with the bag's price). `positive` also refuses ₹0.
   */
  private async assertBuyingCost(
    tx: Tx,
    t: TenantContext,
    product: {
      id: string;
      conversions: Map<string, { factorToBase: Decimal; unitCode: string }>;
      baseUnitCode: string;
    },
    baseCost: Decimal,
    positive: boolean,
  ) {
    if (positive && baseCost.lte(0))
      throw new DomainError('UNIT_COST_REQUIRED', 'Enter the buying price (more than ₹0)');
    const prices = await tx.productUnitPrice.findMany({
      where: { organizationId: t.organizationId, productId: product.id, isActive: true },
      select: { unitId: true, quantity: true, price: true },
    });
    let cheapest: Decimal | null = null;
    for (const p of prices) {
      const factor = product.conversions.get(p.unitId)?.factorToBase;
      const per = new Decimal(p.quantity.toString()).mul(factor ?? 0);
      if (per.lte(0)) continue;
      const perBase = new Decimal(p.price.toString()).div(per);
      cheapest = cheapest === null ? perBase : Decimal.min(cheapest, perBase);
    }
    if (
      cheapest !== null &&
      baseCost.gt(cheapest.toDecimalPlaces(COST_SCALE, Decimal.ROUND_HALF_UP))
    )
      throw new DomainError(
        'COST_ABOVE_PRICE',
        `The buying price is more than the selling price (₹${cheapest.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2)} per ${product.baseUnitCode})`,
        {
          sellingPricePerBaseUnit: cheapest.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
          baseUnitCode: product.baseUnitCode,
        },
      );
  }

  /** The supplier must be one of this shop's own, switched on. */
  private async assertSupplier(tx: Tx, t: TenantContext, supplierId?: string) {
    if (!supplierId) return;
    const s = await tx.supplier.findFirst({
      where: { id: supplierId, organizationId: t.organizationId, deletedAt: null },
      select: { isActive: true },
    });
    if (!s) throw new AppException('SUPPLIER_NOT_FOUND', 'Supplier not found', 404);
    if (!s.isActive) throw new DomainError('SUPPLIER_INACTIVE', 'This supplier is switched off');
  }

  /** Records on the supplier that this stock came from them (history only, no money). */
  private async noteSupplier(
    tx: Tx,
    t: TenantContext,
    ctx: StockContext,
    supplierId: string | undefined,
    productId: string,
    movementId: string,
    baseQuantity: Decimal,
  ) {
    if (!supplierId) return;
    await tx.stockSupplierNote.create({
      data: {
        organizationId: t.organizationId,
        branchId: ctx.branchId,
        supplierId,
        productId,
        movementId,
        quantity: baseQuantity.toFixed(3),
        createdById: t.userId,
      },
    });
  }

  private ctx(t: TenantContext): StockContext {
    if (!t.branchId)
      throw new AppException('BRANCH_REQUIRED', 'x-branch-id header is required', 400);
    return { organizationId: t.organizationId, branchId: t.branchId, actorId: t.userId };
  }

  /** Converts a quantity and per-unit cost given in any configured unit into base units. */
  private async convert(
    tx: Tx,
    t: TenantContext,
    productId: string,
    unitId: string,
    quantity: Decimal,
    unitCost: string | undefined,
    priceUnitId?: string,
  ) {
    const product = await this.catalog.stockRules(tx, t.organizationId, productId);
    const conv = product.conversions.get(unitId);
    const priceConv = priceUnitId ? product.conversions.get(priceUnitId) : conv;
    if (!conv || !priceConv)
      throw new AppException('UNIT_NOT_CONFIGURED', 'This unit is not set up for the product', 422);
    const baseQuantity = toBaseQuantity(quantity, conv.factorToBase);
    // the cost (and MRP) may be given per pack while the quantity is in loose units
    const baseCost = new Decimal(unitCost ?? '0')
      .div(priceConv.factorToBase)
      .toDecimalPlaces(COST_SCALE, Decimal.ROUND_HALF_UP);
    return { product, baseQuantity, baseCost, factor: priceConv.factorToBase };
  }

  /** MRP and manufacture date for a batch; a medicine (batch-MRP pricing) cannot be received without an MRP. */
  private batchPricing(
    product: { priceSource?: string },
    factor: Decimal,
    mrp: string | undefined,
    manufacturedOn: string | undefined,
    existingBatchId?: string,
  ) {
    if (mrp === undefined) {
      // stock added to a batch that already exists keeps the MRP that batch was recorded with
      if (product.priceSource === 'BATCH_MRP' && !existingBatchId)
        throw new DomainError('MRP_REQUIRED', 'Enter the MRP printed on the pack for this batch');
      return {};
    }
    return { mrp, mrpFactor: factor.toFixed(6), ...(manufacturedOn ? { manufacturedOn } : {}) };
  }

  private async assertNegativeOverrideAllowed(
    t: TenantContext,
    dto: StockAdjustmentDto,
  ): Promise<void> {
    const perms = await this.rolePerms.get(t.roleId);
    if (!perms.isOwner && !perms.keys.has('stock.override_negative')) {
      throw new AppException(
        'FORBIDDEN',
        'You do not have permission to take stock below zero',
        403,
        { required: ['stock.override_negative'] },
      );
    }
    if (!dto.notes || dto.notes.trim().length < 5) {
      throw new DomainError(
        'OVERRIDE_REASON_REQUIRED',
        'Explain why stock may go below zero (notes)',
      );
    }
  }
}
