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
import { SCHEDULES } from './domain/mrp';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PERCENT = /^\d{1,3}(\.\d{1,4})?$/;
const trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

export const LICENCE_FORMS = ['FORM_20', 'FORM_21', 'FORM_20B', 'FORM_21B', 'OTHER'] as const;

export class LicenceDto {
  @IsIn(LICENCE_FORMS) form!: (typeof LICENCE_FORMS)[number];
  @trim() @IsString() @MinLength(2) @MaxLength(60) number!: string;
  @IsOptional() @Matches(DATE, { message: 'validUntil must be YYYY-MM-DD' }) validUntil?: string;
}

export class UpdateLicenceDto {
  @IsOptional() @trim() @IsString() @MinLength(2) @MaxLength(60) number?: string;
  @IsOptional() @Matches(DATE, { message: 'validUntil must be YYYY-MM-DD' }) validUntil?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

/** Correct the printed MRP of one batch (per pack, as it was received). */
export class UpdateBatchDto {
  @Matches(/^\d{1,9}(\.\d{1,2})?$/, { message: 'mrp must be a decimal string like "45.50"' })
  mrp!: string;
}

export class PharmacistDto {
  @trim() @IsString() @MinLength(2) @MaxLength(100) name!: string;
  @trim() @IsString() @MinLength(2) @MaxLength(60) registrationNo!: string;
  @IsOptional() @trim() @IsString() @MaxLength(60) councilState?: string;
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}

export class UpdatePharmacistDto {
  @IsOptional() @trim() @IsString() @MinLength(2) @MaxLength(100) name?: string;
  @IsOptional() @trim() @IsString() @MinLength(2) @MaxLength(60) registrationNo?: string;
  @IsOptional() @trim() @IsString() @MaxLength(60) councilState?: string;
  @IsOptional() @IsBoolean() isDefault?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class DrugDetailsDto {
  @trim() @IsString() @MinLength(2) @MaxLength(160) genericName!: string;
  @IsOptional() @trim() @IsString() @MaxLength(60) strength?: string;
  @IsOptional() @trim() @IsString() @MaxLength(60) dosageForm?: string;
  @IsOptional() @trim() @IsString() @MaxLength(120) manufacturer?: string;
  @IsOptional() @IsIn(SCHEDULES) schedule?: (typeof SCHEDULES)[number];
  @IsOptional() @trim() @IsString() @MaxLength(60) packSize?: string;
  @IsOptional() @IsIn(['NORMAL', 'COLD']) storage?: 'NORMAL' | 'COLD';
  /** Usual discount on MRP, in percent (e.g. "10"). */
  @IsOptional()
  @Matches(PERCENT, { message: 'defaultDiscountPercent must be like "10" or "7.5"' })
  defaultDiscountPercent?: string;
}

export class MedicineSearchQuery {
  @trim() @IsString() @MaxLength(80) q!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number;
}

export class PrescriberQuery {
  @IsOptional() @trim() @IsString() @MaxLength(80) q?: string;
}

export class RegisterQuery {
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5000) limit?: number;
}

export class ExpiryReportQuery {
  /** 0 = already expired; 1, 2, 3, 6 = expiring within that many months. */
  @IsOptional() @Type(() => Number) @IsInt() @IsIn([0, 1, 2, 3, 6, 12]) months?: number;
}

export class InsightsQuery {
  @IsOptional() @Type(() => Number) @IsInt() @IsIn([7, 14, 30, 90]) days?: number;
}

export class DateRangeQuery {
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
}

export class PharmacySettingsDto {
  /** Schedule X drugs may be billed in this shop (needs pharmacy.schedule_x to bill). */
  @IsOptional() @IsBoolean() scheduleXEnabled?: boolean;
}

export class PrescriptionDto {
  @trim() @IsString() @MinLength(2) @MaxLength(120) prescriberName!: string;
  @IsOptional() @trim() @IsString() @MaxLength(60) prescriberRegNo?: string;
  @trim() @IsString() @MinLength(2) @MaxLength(120) patientName!: string;
  @trim() @IsString() @MinLength(3) @MaxLength(240) patientAddress!: string;
  @IsOptional() @trim() @IsString() @MaxLength(20) patientAge?: string;
  @Matches(DATE, { message: 'prescriptionDate must be YYYY-MM-DD' }) prescriptionDate!: string;
}

export const MEDICINE_FORMS = [
  'TABLET',
  'CAPSULE',
  'SYRUP',
  'INJECTION',
  'OINTMENT',
  'OTHER',
] as const;

/** One call that creates the product, its strip/tablet units and its drug details. */
export class CreateMedicineDto extends DrugDetailsDto {
  @trim() @IsString() @MinLength(2) @MaxLength(150) name!: string;
  @IsIn(MEDICINE_FORMS) form!: (typeof MEDICINE_FORMS)[number];
  /** Tablets or capsules in one strip (TABLET and CAPSULE only). */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) packQuantity?: number;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @trim() @IsString() @MaxLength(64) barcode?: string;
  /** Alert level, in tablets (or bottles/tubes). */
  @IsOptional() @Matches(/^\d{1,9}(\.\d{1,3})?$/) minStockLevel?: string;
  /** GST rate in percent (default 5) and HSN code (default 3004), as on the supplier's bill. */
  @IsOptional()
  @Matches(PERCENT, { message: 'gstRatePercent must be like "5" or "12"' })
  gstRatePercent?: string;
  @IsOptional() @Matches(/^\d{4,8}$/, { message: 'hsnCode must be 4-8 digits' }) hsnCode?: string;
}

/** Many medicines at once (a pasted list). Rows whose brand name already exists are skipped. */
export class ImportMedicinesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => CreateMedicineDto)
  rows!: CreateMedicineDto[];
}
