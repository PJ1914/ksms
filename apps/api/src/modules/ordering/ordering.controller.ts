import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { IDEMPOTENCY_HEADER } from '@ksms/constants';
import type { AppRequest, TenantContext } from '../../common/auth/auth.types';
import {
  AuthenticatedOnly,
  Public,
  RequireBranch,
  RequirePermission,
  Tenant,
} from '../../common/auth/decorators';
import {
  CancelOrderDto,
  CreateTableDto,
  OrderStatusDto,
  OrdersQuery,
  PayOrderDto,
  PlaceOrderDto,
  ShopOpenDto,
  SinceQuery,
  UpdateTableDto,
} from './ordering.dto';
import { OrderingService } from './ordering.service';
import { PublicThrottled } from './public-throttle';
import { TablesService } from './tables.service';

const meta = (req: AppRequest) => ({ correlationId: req.id, ipAddress: req.ip });

/** No login. A token in the address is the only key; a wrong one is a plain 404. */
@ApiTags('Ordering (public)')
@Controller('public')
export class PublicOrderingController {
  constructor(private readonly ordering: OrderingService) {}

  @Public()
  @PublicThrottled()
  @Get('menu/:tableToken')
  @ApiOperation({ summary: 'The menu for the table behind a QR link' })
  menu(@Param('tableToken') tableToken: string) {
    return this.ordering.publicMenu(tableToken);
  }

  @Public()
  @PublicThrottled()
  @Post('orders/:tableToken')
  @ApiOperation({ summary: 'Place an order. Needs an Idempotency-Key header' })
  place(
    @Param('tableToken') tableToken: string,
    @Headers(IDEMPOTENCY_HEADER) key: string | undefined,
    @Body() dto: PlaceOrderDto,
  ) {
    return this.ordering.placeOrder(tableToken, key, dto);
  }

  @Public()
  @PublicThrottled()
  @Get('orders/:statusToken')
  @ApiOperation({ summary: "The customer's order status page" })
  status(@Param('statusToken') statusToken: string) {
    return this.ordering.publicStatus(statusToken);
  }
}

@ApiTags('Ordering')
@ApiBearerAuth()
@ApiSecurity('branch')
@RequireBranch()
@Controller()
export class OrdersController {
  constructor(
    private readonly ordering: OrderingService,
    private readonly tables: TablesService,
  ) {}

  @Get('orders')
  @RequirePermission('order.read')
  list(@Tenant() t: TenantContext, @Query() q: OrdersQuery) {
    return this.ordering.list(t, q);
  }

  @Post('orders/:id/accept')
  @HttpCode(200)
  @RequirePermission('order.accept')
  accept(
    @Tenant() t: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AppRequest,
  ) {
    return this.ordering.accept(t, id, meta(req));
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  @RequirePermission('order.cancel')
  cancel(
    @Tenant() t: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelOrderDto,
    @Req() req: AppRequest,
  ) {
    return this.ordering.cancel(t, id, dto.reason, meta(req));
  }

  @Get('kitchen/orders')
  @RequirePermission('kot.read')
  @ApiOperation({ summary: 'Orders to cook. No prices, no customer details' })
  kitchen(@Tenant() t: TenantContext, @Query() q: SinceQuery) {
    return this.ordering.kitchen(t, q);
  }

  /** PREPARING and READY need kot.update; SERVED needs order.collect. Checked inside, per target state. */
  @Post('orders/:id/status')
  @HttpCode(200)
  @AuthenticatedOnly()
  @ApiOperation({ summary: 'PREPARING / READY (kot.update) or SERVED (order.collect)' })
  status(
    @Tenant() t: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: OrderStatusDto,
  ) {
    return this.ordering.setStatus(t, id, dto);
  }

  @Post('orders/:id/pay')
  @HttpCode(200)
  @RequirePermission('order.collect', 'sale.create')
  @ApiOperation({
    summary: 'Take payment: creates the normal sale and bill. Needs an Idempotency-Key header',
  })
  pay(
    @Tenant() t: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers(IDEMPOTENCY_HEADER) key: string | undefined,
    @Body() dto: PayOrderDto,
    @Req() req: AppRequest,
  ) {
    return this.ordering.pay(t, key, id, dto, meta(req));
  }

  // ----- tables -----
  @Get('tables')
  @RequirePermission('table.manage')
  listTables(@Tenant() t: TenantContext) {
    return this.tables.list({ organizationId: t.organizationId, branchId: t.branchId! });
  }

  @Post('tables')
  @RequirePermission('table.manage')
  @ApiOperation({ summary: 'Add a table. The QR link is shown only now' })
  createTable(@Tenant() t: TenantContext, @Body() dto: CreateTableDto, @Req() req: AppRequest) {
    return this.tables.create(
      { organizationId: t.organizationId, branchId: t.branchId!, actorId: t.userId },
      dto,
      meta(req),
    );
  }

  @Patch('tables/:id')
  @RequirePermission('table.manage')
  updateTable(
    @Tenant() t: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTableDto,
    @Req() req: AppRequest,
  ) {
    return this.tables.update(
      { organizationId: t.organizationId, branchId: t.branchId!, actorId: t.userId },
      id,
      dto,
      meta(req),
    );
  }

  @Post('tables/:id/rotate-token')
  @HttpCode(200)
  @RequirePermission('table.manage')
  @ApiOperation({ summary: 'A new QR link. The old one stops working at once' })
  rotate(
    @Tenant() t: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AppRequest,
  ) {
    return this.tables.rotate(
      { organizationId: t.organizationId, branchId: t.branchId!, actorId: t.userId },
      id,
      meta(req),
    );
  }

  // ----- open / closed -----
  @Get('ordering/open')
  @RequirePermission('table.manage')
  shopOpen(@Tenant() t: TenantContext) {
    return this.ordering.shopOpen(t);
  }

  @Put('ordering/open')
  @RequirePermission('table.manage')
  setOpen(@Tenant() t: TenantContext, @Body() dto: ShopOpenDto, @Req() req: AppRequest) {
    return this.ordering.setShopOpen(t, dto.open, meta(req));
  }
}
