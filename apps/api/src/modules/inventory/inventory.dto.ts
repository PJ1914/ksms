import { KeysetQuery } from '../../common/pagination/keyset.dto';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const QTY = /^\d{1,11}(\.\d{1,3})?$/;
const SIGNED_QTY = /^-?\d{1,11}(\.\d{1,3})?$/;
const COST = /^\d{1,10}(\.\d{1,4})?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

/** "a,b,c" in the query string becomes a list (several choices for one filter). */
const list = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean)
      : value,
  );

export class OpeningStockDto {
  @IsUUID() productId!: string;
  /** Unit the quantity and cost are expressed in (any unit set up for the product, e.g. BAG). */
  @IsUUID() unitId!: string;
  @Matches(QTY, { message: 'quantity must be a positive decimal string' }) quantity!: string;
  /** Cost of ONE of the given unit (e.g. one bag), excluding tax. */
  @Matches(COST, { message: 'unitCost must be a non-negative decimal string' }) unitCost!: string;
  @IsOptional() @IsUUID() batchId?: string;
  @IsOptional() @trim() @IsString() @MaxLength(40) batchNumber?: string;
  @IsOptional() @Matches(DATE, { message: 'expiryDate must be YYYY-MM-DD' }) expiryDate?: string;
  /** Optional: the supplier this stock came from. Noted on the supplier; no money is recorded. */
  @IsOptional() @IsUUID() supplierId?: string;
  /** Medicines: printed MRP of ONE of the given unit (required for medicines), and the manufacture date. */
  @IsOptional()
  @Matches(COST, { message: 'mrp must be a non-negative decimal string' })
  mrp?: string;
  @IsOptional()
  @Matches(DATE, { message: 'manufacturedOn must be YYYY-MM-DD' })
  manufacturedOn?: string;
  /**
   * The unit unitCost and mrp are priced in, when it differs from the quantity's unit: "5 strips + 3 tablets"
   * goes in as 53 TAB with the prices of one STRIP. Defaults to unitId.
   */
  @IsOptional() @IsUUID() priceUnitId?: string;
}

export const ADJUSTMENT_REASONS = [
  'COUNT_CORRECTION',
  'DAMAGE',
  'EXPIRY',
  'LOSS',
  'FOUND',
  'OTHER',
  'RECEIVED',
] as const;
export type AdjustmentReasonInput = (typeof ADJUSTMENT_REASONS)[number];

export class StockAdjustmentDto {
  @IsUUID() productId!: string;
  @IsUUID() unitId!: string;
  /** Signed: negative removes stock (damage, expiry, loss), positive adds (found, count correction). */
  @Matches(SIGNED_QTY, { message: 'quantity must be a signed decimal string, e.g. "-2" or "5.5"' })
  quantity!: string;
  @IsIn(ADJUSTMENT_REASONS) reason!: AdjustmentReasonInput;
  @IsOptional() @trim() @IsString() @MaxLength(300) notes?: string;
  /** Batch to adjust (required for batch/expiry-tracked products when removing stock). */
  @IsOptional() @IsUUID() batchId?: string;
  /** For stock found: which (possibly new) batch it goes into. */
  @IsOptional() @trim() @IsString() @MaxLength(40) batchNumber?: string;
  @IsOptional() @Matches(DATE, { message: 'expiryDate must be YYYY-MM-DD' }) expiryDate?: string;
  /** For stock found: cost of ONE of the given unit; defaults to the current average cost. */
  @IsOptional()
  @Matches(COST, { message: 'unitCost must be a non-negative decimal string' })
  unitCost?: string;
  /** Optional: the supplier added stock came from (only when adding stock). */
  @IsOptional() @IsUUID() supplierId?: string;
  /** Medicines, when adding stock: printed MRP of ONE of the given unit, and the manufacture date. */
  @IsOptional()
  @Matches(COST, { message: 'mrp must be a non-negative decimal string' })
  mrp?: string;
  @IsOptional()
  @Matches(DATE, { message: 'manufacturedOn must be YYYY-MM-DD' })
  manufacturedOn?: string;
  /** The unit unitCost and mrp are priced in, when it differs from unitId (see OpeningStockDto). */
  @IsOptional() @IsUUID() priceUnitId?: string;
  /** Allow the balance to go below zero. Needs the shop setting, the stock.override_negative permission and notes. */
  @IsOptional() @IsBoolean() allowNegative?: boolean;
}

export class BalancesQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @IsOptional() @trim() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsUUID() categoryId?: string;
  /** Only products at or below their minimum stock level. */
  @IsOptional() @IsIn(['true', 'false']) lowStock?: 'true' | 'false';
  /** Only products with stock > 0. */
  @IsOptional() @IsIn(['true', 'false']) inStock?: 'true' | 'false';
  /** Only products whose average buying cost is not set (₹0). Needs stock.view_cost. */
  @IsOptional() @IsIn(['true', 'false']) costMissing?: 'true' | 'false';
  /** Only products with nothing on the shelf (zero or below). */
  @IsOptional() @IsIn(['true', 'false']) outOfStock?: 'true' | 'false';
  @IsOptional() @IsIn(['ACTIVE', 'INACTIVE', 'DISCONTINUED']) status?:
    'ACTIVE' | 'INACTIVE' | 'DISCONTINUED';
  /** Several categories at once, comma separated (a product in any of them, sub-categories included). */
  @IsOptional()
  @list()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  categoryIds?: string[];
  /** Several stock levels at once, comma separated: low, out, in. A product matching any of them is listed. */
  @IsOptional()
  @list()
  @IsArray()
  @ArrayMaxSize(3)
  @IsIn(['low', 'out', 'in'], { each: true })
  levels?: ('low' | 'out' | 'in')[];
  /** Several product statuses at once, comma separated. */
  @IsOptional()
  @list()
  @IsArray()
  @ArrayMaxSize(3)
  @IsIn(['ACTIVE', 'INACTIVE', 'DISCONTINUED'], { each: true })
  statuses?: ('ACTIVE' | 'INACTIVE' | 'DISCONTINUED')[];
  /** name (default), quantity on hand, created (when the product was first added) or updated (last change to the product or its stock); ties go by name. */
  @IsOptional()
  @IsIn(['name', 'quantity', 'created', 'updated'])
  sort?: 'name' | 'quantity' | 'created' | 'updated';
  @IsOptional() @IsIn(['asc', 'desc']) order?: 'asc' | 'desc';
}

/** Correct a product's average buying cost for the stock already on hand (no quantity change). */
export class CostCorrectionDto {
  @IsUUID() productId!: string;
  /** Unit the cost is given in (any unit set up for the product); the base unit when left out. */
  @IsOptional() @IsUUID() unitId?: string;
  /** Buying price of ONE of the given unit. Must be more than zero and not above the selling price. */
  @Matches(COST, { message: 'unitCost must be a non-negative decimal string' }) unitCost!: string;
}

export const MOVEMENT_TYPES = [
  'OPENING',
  'PURCHASE_RECEIPT',
  'SALE',
  'SALE_RETURN',
  'PURCHASE_RETURN',
  'ADJUSTMENT_IN',
  'ADJUSTMENT_OUT',
  'DAMAGE',
  'EXPIRY',
  'CANCELLATION_REVERSAL',
  'TRANSFER_IN',
  'TRANSFER_OUT',
] as const;

export class MovementsQuery extends KeysetQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @IsOptional() @IsUUID() productId?: string;
  @IsOptional() @IsIn(MOVEMENT_TYPES) type?: (typeof MOVEMENT_TYPES)[number];
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}

export class ExpiringQuery {
  /** Batches expiring within this many days (already-expired batches are always included). */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365) withinDays?: number;
}
