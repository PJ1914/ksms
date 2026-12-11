import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { AppRequest, TenantContext } from '../../common/auth/auth.types';
import { RequireBranch, RequirePermission, Tenant } from '../../common/auth/decorators';
import { PutRecipeDto } from './food.dto';
import { RecipeService } from './recipe.service';

const meta = (req: AppRequest) => ({ correlationId: req.id, ipAddress: req.ip });

@ApiTags('Food')
@ApiBearerAuth()
@ApiSecurity('branch')
@RequireBranch()
@Controller('food')
export class FoodController {
  constructor(private readonly recipes: RecipeService) {}

  @Get('menu/:id/recipe')
  @RequirePermission('product.read')
  @ApiOperation({
    summary: 'Recipe per option, food cost and margin, and a not-yet-confirmed suggestion',
  })
  recipe(@Tenant() t: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.recipes.get(t.organizationId, t.branchId!, id);
  }

  @Put('menu/:id/recipe')
  @RequirePermission('product.manage')
  @ApiOperation({ summary: 'Replace the whole recipe of a menu item' })
  putRecipe(
    @Tenant() t: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PutRecipeDto,
    @Req() req: AppRequest,
  ) {
    return this.recipes.put(t.organizationId, t.userId, id, dto, meta(req));
  }

  @Get('warnings')
  @RequirePermission('stock.read')
  @ApiOperation({ summary: 'Raw items that went below zero (a purchase was probably not entered)' })
  warnings(@Tenant() t: TenantContext) {
    return this.recipes.warnings(t.organizationId, t.branchId!);
  }
}
