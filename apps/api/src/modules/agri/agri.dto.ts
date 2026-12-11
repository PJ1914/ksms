import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { AGRI_KINDS, AGRI_LICENCE_FORMS } from '@ksms/constants';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const PERCENT = /^\d{1,3}(\.\d{1,4})?$/;
const QTY = /^\d{1,9}(\.\d{1,3})?$/;
const trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

// ---------- set-up ----------

export class AgriLicenceDto {
  @IsIn(AGRI_LICENCE_FORMS) form!: (typeof AGRI_LICENCE_FORMS)[number];
  @trim() @IsString() @MinLength(2) @MaxLength(60) number!: string;
  @IsOptional() @Matches(DATE, { message: 'validUntil must be YYYY-MM-DD' }) validUntil?: string;
}

export class UpdateAgriLicenceDto {
  @IsOptional() @trim() @IsString() @MinLength(2) @MaxLength(60) number?: string;
  @IsOptional() @Matches(DATE, { message: 'validUntil must be YYYY-MM-DD' }) validUntil?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

class MonthRangeDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(12) from!: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(12) to!: number;
}

export class AgriSettingsDto {
  /** Subsidised fertilizer bills must carry the government PoS receipt number. */
  @IsOptional() @IsBoolean() requirePosReceipt?: boolean;
  /** Subsidised fertilizer and pesticide bills must name a farmer with a village (default on). */
  @IsOptional() @IsBoolean() requireFarmer?: boolean;
  @IsOptional() @ValidateNested() @Type(() => MonthRangeDto) kharif?: MonthRangeDto;
  @IsOptional() @ValidateNested() @Type(() => MonthRangeDto) rabi?: MonthRangeDto;
  /** Reminder text with {name}, {amount}, {date} and {shop}. */
  @IsOptional() @trim() @IsString() @MaxLength(400) reminderTemplate?: string;
}

// ---------- products ----------

export class AgriDetailsDto {
  @IsIn(AGRI_KINDS) kind!: (typeof AGRI_KINDS)[number];
  @IsOptional() @trim() @IsString() @MaxLength(160) composition?: string;
  @IsOptional() @trim() @IsString() @MaxLength(60) formulation?: string;
  @IsOptional() @trim() @IsString() @MaxLength(120) manufacturer?: string;
  @IsOptional() @trim() @IsString() @MaxLength(80) registrationNo?: string;
  @IsOptional() @IsIn(['RED', 'YELLOW', 'BLUE', 'GREEN']) toxicityLabel?: string;
  @IsOptional() @trim() @IsString() @MaxLength(60) crop?: string;
  @IsOptional() @trim() @IsString() @MaxLength(80) variety?: string;
  @IsOptional() @IsIn(['CERTIFIED', 'TRUTHFUL', 'FOUNDATION']) seedClass?: string;
  @IsOptional() @IsBoolean() isSubsidised?: boolean;
  @IsOptional() @trim() @IsString() @MaxLength(60) packSize?: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  cropsUsedFor?: string[];
  /** Price from the batch MRP (default for everything with a printed MRP). Tools and loose goods may turn it off. */
  @IsOptional() @IsBoolean() usesMrp?: boolean;
  @IsOptional()
  @Matches(PERCENT, { message: 'gstRatePercent must be like "5" or "18"' })
  gstRatePercent?: string;
  @IsOptional() @Matches(/^\d{4,8}$/, { message: 'hsnCode must be 4-8 digits' }) hsnCode?: string;
}

/** Units an agri product is counted in; the pack unit is the bag, bottle, packet or drum it is bought in. */
export const AGRI_BASE_UNITS = ['KG', 'G', 'L', 'ML', 'PCS', 'PACKET'] as const;
export const AGRI_PACK_UNITS = [
  'BAG',
  'SACK',
  'BOTTLE',
  'PACKET',
  'POUCH',
  'DRUM',
  'CAN',
  'BOX',
  'TIN',
  'CARTON',
] as const;

/** One call that creates the product, its units and its agri details. */
export class CreateAgriProductDto extends AgriDetailsDto {
  @trim() @IsString() @MinLength(2) @MaxLength(150) name!: string;
  @IsIn(AGRI_BASE_UNITS) baseUnit!: (typeof AGRI_BASE_UNITS)[number];
  /** The pack it is bought in (a 45 kg BAG, a 250 ml BOTTLE). Leave out for loose items. */
  @IsOptional() @IsIn(AGRI_PACK_UNITS) packUnit?: (typeof AGRI_PACK_UNITS)[number];
  /** How many base units one pack holds (45 for a 45 kg bag). */
  @IsOptional()
  @Matches(QTY, { message: 'packQuantity must be a positive decimal' })
  packQuantity?: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @trim() @IsString() @MaxLength(64) barcode?: string;
  @IsOptional() @Matches(QTY) minStockLevel?: string;
}

export class ImportAgriProductsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => CreateAgriProductDto)
  rows!: CreateAgriProductDto[];
}

export class AgriSearchQuery {
  @trim() @IsString() @MaxLength(80) q!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number;
  /** Narrow to one kind of product. */
  @IsOptional() @IsIn(AGRI_KINDS) kind?: (typeof AGRI_KINDS)[number];
}

// ---------- kits ----------

export class KitItemDto {
  @IsUUID() productId!: string;
  @IsUUID() unitId!: string;
  @Matches(QTY, { message: 'quantity must be a positive decimal' }) quantity!: string;
}

export class KitDto {
  @trim() @IsString() @MinLength(2) @MaxLength(80) name!: string;
  @IsOptional() @trim() @IsString() @MaxLength(40) crop?: string;
  @IsOptional() @trim() @IsString() @MaxLength(240) notes?: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => KitItemDto)
  items!: KitItemDto[];
}

export class UpdateKitDto {
  @IsOptional() @trim() @IsString() @MinLength(2) @MaxLength(80) name?: string;
  @IsOptional() @trim() @IsString() @MaxLength(40) crop?: string;
  @IsOptional() @trim() @IsString() @MaxLength(240) notes?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => KitItemDto)
  items?: KitItemDto[];
}

// ---------- reports ----------

export class DateRangeQuery {
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
}

export class MonthQuery {
  /** YYYY-MM; the current month when left out. */
  @IsOptional() @Matches(MONTH, { message: 'month must be YYYY-MM' }) month?: string;
}

export class BoardQuery {
  /** Also list seeds on the board (fertilizer is always listed). */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === 'true' || value === true)
  @IsBoolean()
  seeds?: boolean;
  /** Also list pesticides on the board. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === 'true' || value === true)
  @IsBoolean()
  pesticides?: boolean;
}

export class InsightsQuery {
  @IsOptional() @Type(() => Number) @IsInt() @IsIn([7, 14, 30, 90, 180]) days?: number;
}

export class ExpiryQuery {
  /** 0 = already expired; 1, 2, 3, 6 = expiring within that many months. */
  @IsOptional() @Type(() => Number) @IsInt() @IsIn([0, 1, 2, 3, 6, 12]) months?: number;
}

export class PosCheckDto {
  @IsUUID() productId!: string;
  /** What the government PoS machine shows, in the product's base unit (kg, litre, piece). */
  @Matches(QTY, { message: 'posQuantity must be a decimal like "120" or "120.5"' })
  posQuantity!: string;
  @IsOptional() @Matches(DATE) checkDate?: string;
  @IsOptional() @trim() @IsString() @MaxLength(200) note?: string;
}

export class PosCheckQuery {
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
  @IsOptional() @IsUUID() productId?: string;
}

// ---------- farmers and dues ----------

export class VillageQuery {
  @trim() @IsString() @MinLength(1) @MaxLength(80) village!: string;
}

export class DuesQuery {
  /** Only farmers whose harvest due date has passed. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === 'true' || value === true)
  @IsBoolean()
  overdue?: boolean;
}
