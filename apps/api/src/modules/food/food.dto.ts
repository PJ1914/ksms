import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateNested,
} from 'class-validator';

const MONEY = /^\d{1,11}(\.\d{1,2})?$/;

export class MenuOptionDto {
  @IsIn(['PLATE', 'SINGLE']) unit!: 'PLATE' | 'SINGLE';
  @Matches(MONEY, { message: 'price must be a non-negative decimal string' }) price!: string;
}

export class CreateMenuItemDto {
  @IsString() @Length(2, 150) name!: string;
  /** Menu group: Puri, Chaat, Pav, Extras, or one the owner adds. */
  @IsString() @Length(2, 80) group!: string;
  @IsBoolean() isVeg!: boolean;
  /** Price of one serving. Leave out when the item has options. */
  @IsOptional()
  @Matches(MONEY, { message: 'price must be a non-negative decimal string' })
  price?: string;
  /** Plate / single prices. Replaces `price`. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2)
  @ValidateNested({ each: true })
  @Type(() => MenuOptionDto)
  options?: MenuOptionDto[];
}

export class AvailabilityDto {
  @IsBoolean() isAvailable!: boolean;
}

const QTY = /^\d{1,11}(\.\d{1,3})?$/;

export class RecipeLineDto {
  @IsUUID() rawProductId!: string;
  /** The unit the quantity is in: any unit of the raw item. */
  @IsUUID() unitId!: string;
  @Matches(QTY, { message: 'quantity must be a positive decimal string' }) quantity!: string;
}

export class RecipeOptionDto {
  /** The unit the dish is sold in (plate, single, or the base unit). */
  @IsUUID() unitId!: string;
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => RecipeLineDto)
  lines!: RecipeLineDto[];
}

/** The whole recipe, for every option. Anything not listed is removed. */
export class PutRecipeDto {
  @IsArray()
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => RecipeOptionDto)
  options!: RecipeOptionDto[];
}
