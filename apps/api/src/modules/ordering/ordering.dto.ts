import { PAYMENT_METHODS, type PaymentMethod } from '@ksms/constants';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

const trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

export class PublicOrderItemDto {
  @IsUUID() productId!: string;
  @IsUUID() unitId!: string;
  /** Whole number of servings, 1 to 50. */
  @Matches(/^\d{1,2}$/, { message: 'quantity must be a whole number from 1 to 50' })
  quantity!: string;
  @IsOptional() @trim() @IsString() @MaxLength(120) note?: string;
}

/** Everything about prices, totals and availability is decided by the server; there is no field for it here. */
export class PlaceOrderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => PublicOrderItemDto)
  items!: PublicOrderItemDto[];
  @IsIn(['COUNTER', 'ONLINE']) payMode!: 'COUNTER' | 'ONLINE';
  @IsOptional() @trim() @IsString() @Length(1, 60) name?: string;
  @IsOptional()
  @Matches(/^\+?[\d ]{10,15}$/, { message: 'phone must be 10 to 15 digits' })
  phone?: string;
}

export class OrdersQuery {
  @IsOptional()
  @IsIn([
    'AWAITING_ACCEPT',
    'AWAITING_PAYMENT',
    'IN_KITCHEN',
    'PREPARING',
    'READY',
    'SERVED',
    'CANCELLED',
    'EXPIRED',
  ])
  state?: string;
  /** ISO time: only orders changed after it (for refreshing the screen). */
  @IsOptional() @IsDateString() since?: string;
}

export class SinceQuery {
  @IsOptional() @IsDateString() since?: string;
}

export class CancelOrderDto {
  @trim() @IsString() @Length(2, 200) reason!: string;
}

export class OrderStatusDto {
  @IsIn(['PREPARING', 'READY', 'SERVED']) state!: 'PREPARING' | 'READY' | 'SERVED';
}

export class PayOrderDto {
  @IsIn(PAYMENT_METHODS) method!: PaymentMethod;
  @IsOptional() @trim() @IsString() @MaxLength(100) referenceNo?: string;
}

export class CreateTableDto {
  @trim() @IsString() @Length(1, 40) label!: string;
}

export class UpdateTableDto {
  @IsOptional() @trim() @IsString() @Length(1, 40) label?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class ShopOpenDto {
  @IsBoolean() open!: boolean;
}
