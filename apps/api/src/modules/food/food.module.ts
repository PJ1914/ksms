import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { FoodController } from './food.controller';
import { FoodService } from './food.service';
import { RecipeService } from './recipe.service';

/** Food counter: menu items and the sold-out switch (docs/architecture/FOOD.md). */
@Module({
  imports: [CatalogModule],
  controllers: [FoodController],
  providers: [FoodService, RecipeService],
  exports: [RecipeService],
})
export class FoodModule {}
