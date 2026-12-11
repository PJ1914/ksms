import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsUUID, Matches, ValidateNested } from 'class-validator';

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
