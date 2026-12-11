import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from 'class-validator';

const trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

/** Agri fields of a supplier. `null` clears a value. */
export class SupplierAgriDto {
  /** Form O / principal certificate reference: the company the fertilizer licence is sourced from. */
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @trim()
  @IsString()
  @MaxLength(80)
  sourceCertificateRef?: string | null;

  /** The company takes back stock up to this many days before its expiry. */
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsInt()
  @Min(0)
  @Max(730)
  returnWindowDays?: number | null;
}
