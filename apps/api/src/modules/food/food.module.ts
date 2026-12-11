import { Module } from '@nestjs/common';
import { FoodController } from './food.controller';
import { RecipeService } from './recipe.service';

/** Food counter recipes and raw-stock warnings (docs/architecture/FOOD.md). The menu itself lives in catalog. */
@Module({
  controllers: [FoodController],
  providers: [RecipeService],
  exports: [RecipeService],
})
export class FoodModule {}
