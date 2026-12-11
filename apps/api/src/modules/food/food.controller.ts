import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { AppRequest, TenantContext } from '../../common/auth/auth.types';
import { RequireBranch, RequirePermission, Tenant } from '../../common/auth/decorators';
import { AvailabilityDto, CreateMenuItemDto, PutRecipeDto } from './food.dto';
import { RecipeService } from './recipe.service';
import { FoodService } from './food.service';

const meta = (req: AppRequest) => ({ correlationId: req.id, ipAddress: req.ip });

@ApiTags('Food')
@ApiBearerAuth()
@ApiSecurity('branch')
@RequireBranch()
@Controller('food')
export class FoodController {
  constructor(
    private readonly food: FoodService,
    private readonly recipes: RecipeService,
  ) {}

  @Get('menu')
  @RequirePermission('product.read')
  @ApiOperation({ summary: 'Menu items with group, veg flag, options and sold-out state' })
  menu(@Tenant() t: TenantContext) {
    return this.food.listMenu(t.organizationId);
  }

  @Post('menu')
  @RequirePermission('product.manage')
  create(@Tenant() t: TenantContext, @Body() dto: CreateMenuItemDto, @Req() req: AppRequest) {
    return this.food.createMenuItem(t.organizationId, t.userId, dto, meta(req));
  }

  @Post('menu/import-starter')
  @RequirePermission('product.manage')
  @ApiOperation({ summary: 'Add the starter menu; items already on the menu are skipped' })
  importStarter(@Tenant() t: TenantContext, @Req() req: AppRequest) {
    return this.food.importStarterMenu(t.organizationId, t.userId, meta(req));
  }

  @Patch('menu/:id/availability')
  @RequirePermission('product.manage')
  @ApiOperation({ summary: 'Sold out / available switch' })
  availability(
    @Tenant() t: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AvailabilityDto,
    @Req() req: AppRequest,
  ) {
    return this.food.setAvailability(t.organizationId, t.userId, id, dto.isAvailable, meta(req));
  }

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
