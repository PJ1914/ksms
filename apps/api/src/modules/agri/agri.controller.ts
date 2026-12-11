import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AppRequest, TenantContext } from '../../common/auth/auth.types';
import { RequireBranch, RequirePermission, Tenant } from '../../common/auth/decorators';
import {
  AgriDetailsDto,
  AgriLicenceDto,
  AgriSearchQuery,
  AgriSettingsDto,
  BoardQuery,
  CreateAgriProductDto,
  DateRangeQuery,
  DuesQuery,
  ExpiryQuery,
  ImportAgriProductsDto,
  InsightsQuery,
  KitDto,
  MonthQuery,
  PosCheckDto,
  PosCheckQuery,
  UpdateAgriLicenceDto,
  UpdateKitDto,
  VillageQuery,
} from './agri.dto';
import { AgriReportsService } from './agri-reports.service';
import { AgriService } from './agri.service';
import { SupplierAgriDto } from './supplier-agri.dto';

const meta = (req: AppRequest) => ({ correlationId: req.id, ipAddress: req.ip });

function sendPdf(res: Response, out: { filename: string; buffer: Buffer }) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${out.filename}"`);
  res.end(out.buffer);
}

@ApiTags('Agri')
@ApiBearerAuth()
@ApiSecurity('branch')
@RequireBranch()
@Controller('agri')
export class AgriController {
  constructor(
    private readonly agri: AgriService,
    private readonly reports: AgriReportsService,
  ) {}

  // ---- set-up
  @Get('licences')
  @RequirePermission('product.read')
  @ApiOperation({ summary: 'Fertilizer, pesticide and seed licences of this branch' })
  licences(@Tenant() t: TenantContext) {
    return this.agri.licences(t);
  }

  @Post('licences')
  @RequirePermission('agri.manage')
  @ApiOperation({ summary: 'Add an agri licence to this branch' })
  addLicence(@Tenant() t: TenantContext, @Body() dto: AgriLicenceDto, @Req() req: AppRequest) {
    return this.agri.addLicence(t, dto, meta(req));
  }

  @Patch('licences/:id')
  @RequirePermission('agri.manage')
  @ApiOperation({ summary: 'Change a licence number or validity, or switch it off' })
  updateLicence(
    @Tenant() t: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAgriLicenceDto,
    @Req() req: AppRequest,
  ) {
    return this.agri.updateLicence(t, id, dto, meta(req));
  }

  @Get('settings')
  @RequirePermission('product.read')
  @ApiOperation({ summary: 'Agri settings: PoS receipt rule, farmer rule, seasons, reminder text' })
  settings(@Tenant() t: TenantContext) {
    return this.agri.settings(t.organizationId);
  }

  @Put('settings')
  @RequirePermission('agri.manage')
  @ApiOperation({ summary: 'Change agri settings' })
  updateSettings(@Tenant() t: TenantContext, @Body() dto: AgriSettingsDto, @Req() req: AppRequest) {
    return this.agri.updateSettings(t, dto, meta(req));
  }

  @Get('home')
  @RequirePermission('stock.read')
  @ApiOperation({
    summary: 'Agri Home cards: sales, expiry, return window, dues, villages, licences',
  })
  home(@Tenant() t: TenantContext) {
    return this.agri.home(t);
  }

  // ---- products
  @Get('search')
  @RequirePermission('product.read')
  @ApiOperation({
    summary: 'Find a product by name, brand, composition, manufacturer, crop or barcode',
  })
  search(@Tenant() t: TenantContext, @Query() q: AgriSearchQuery) {
    return this.agri.search(t, q.q, q.limit, false, q.kind);
  }

  @Get('catalogue')
  @RequirePermission('product.read')
  @ApiOperation({
    summary: 'Every agri product with next batch and MRP, for the phone offline copy',
  })
  catalogue(@Tenant() t: TenantContext) {
    return this.agri.catalogue(t);
  }

  @Post('products')
  @RequirePermission('agri.manage')
  @ApiOperation({ summary: 'Create an agri product: product, pack unit and details in one call' })
  createProduct(
    @Tenant() t: TenantContext,
    @Body() dto: CreateAgriProductDto,
    @Req() req: AppRequest,
  ) {
    return this.agri.createProduct(t, dto, meta(req));
  }

  @Post('products/import')
  @RequirePermission('agri.manage')
  @ApiOperation({
    summary: 'Add up to 300 products from a pasted list; names that exist are skipped',
  })
  importProducts(
    @Tenant() t: TenantContext,
    @Body() dto: ImportAgriProductsDto,
    @Req() req: AppRequest,
  ) {
    return this.agri.importProducts(t, dto.rows, meta(req));
  }

  @Get('products/:productId/details')
  @RequirePermission('product.read')
  @ApiOperation({ summary: 'Agri details of a product (null when it is not an agri product)' })
  details(@Tenant() t: TenantContext, @Param('productId', ParseUUIDPipe) id: string) {
    return this.agri.details(t, id);
  }

  @Put('products/:productId/details')
  @RequirePermission('agri.manage')
  @ApiOperation({ summary: 'Make a product an agri product / change its details' })
  saveDetails(
    @Tenant() t: TenantContext,
    @Param('productId', ParseUUIDPipe) id: string,
    @Body() dto: AgriDetailsDto,
    @Req() req: AppRequest,
  ) {
    return this.agri.saveDetails(t, id, dto, meta(req));
  }

  // ---- suppliers
  @Get('suppliers/:supplierId')
  @RequirePermission('supplier.read')
  @ApiOperation({ summary: 'Licence, source certificate and return window of a supplier' })
  supplier(@Tenant() t: TenantContext, @Param('supplierId', ParseUUIDPipe) id: string) {
    return this.agri.supplierAgri(t, id);
  }

  @Patch('suppliers/:supplierId')
  @RequirePermission('agri.manage')
  @ApiOperation({ summary: 'Set a supplier source certificate and return window' })
  updateSupplier(
    @Tenant() t: TenantContext,
    @Param('supplierId', ParseUUIDPipe) id: string,
    @Body() dto: SupplierAgriDto,
    @Req() req: AppRequest,
  ) {
    return this.agri.updateSupplierAgri(t, id, dto, meta(req));
  }

  // ---- kits
  @Get('kits')
  @RequirePermission('product.read')
  @ApiOperation({ summary: 'Crop kits (a ready list of items for a crop)' })
  kits(@Tenant() t: TenantContext) {
    return this.agri.kits(t);
  }

  @Post('kits')
  @RequirePermission('agri.manage')
  @ApiOperation({ summary: 'Create a crop kit' })
  createKit(@Tenant() t: TenantContext, @Body() dto: KitDto, @Req() req: AppRequest) {
    return this.agri.createKit(t, dto, meta(req));
  }

  @Patch('kits/:id')
  @RequirePermission('agri.manage')
  @ApiOperation({ summary: 'Edit, replace the items of, or switch off a kit' })
  updateKit(
    @Tenant() t: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateKitDto,
    @Req() req: AppRequest,
  ) {
    return this.agri.updateKit(t, id, dto, meta(req));
  }

  @Get('kits/:id/lines')
  @RequirePermission('sale.create')
  @ApiOperation({ summary: 'The lines to put on the bill for a kit, with what is in stock' })
  kitLines(@Tenant() t: TenantContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.agri.kitLines(t, id);
  }

  // ---- farmers and dues
  @Get('dues/villages')
  @RequirePermission('customer.read')
  @ApiOperation({ summary: 'Dues grouped by village (the collection route)' })
  villageDues(@Tenant() t: TenantContext, @Query() q: DuesQuery) {
    return this.agri.villageDues(t, q.overdue === true);
  }

  @Get('dues/farmers')
  @RequirePermission('customer.read')
  @ApiOperation({ summary: 'The farmers of one village with what each owes' })
  villageFarmers(@Tenant() t: TenantContext, @Query() q: VillageQuery) {
    return this.agri.villageFarmers(t, q.village);
  }

  @Get('farmers/:customerId')
  @RequirePermission('customer.read')
  @ApiOperation({ summary: 'One farmer: village, due, harvest due date and credit bills' })
  farmer(@Tenant() t: TenantContext, @Param('customerId', ParseUUIDPipe) id: string) {
    return this.agri.farmer(t, id);
  }

  @Get('farmers/:customerId/reminder')
  @RequirePermission('customer.read')
  @ApiOperation({ summary: 'The reminder text for a farmer (for WhatsApp or SMS)' })
  reminder(@Tenant() t: TenantContext, @Param('customerId', ParseUUIDPipe) id: string) {
    return this.agri.reminder(t, id);
  }

  // ---- registers and reports
  @Get('registers/form-n')
  @RequirePermission('agri.register.read')
  @ApiOperation({ summary: 'Daily fertilizer stock register (FCO Form N)' })
  formN(@Tenant() t: TenantContext, @Query() q: DateRangeQuery) {
    return this.reports.formN(t, q.from, q.to);
  }

  @Get('registers/form-n/pdf')
  @RequirePermission('agri.register.read')
  @ApiOperation({ summary: 'Form N as a PDF' })
  async formNPdf(@Tenant() t: TenantContext, @Query() q: DateRangeQuery, @Res() res: Response) {
    sendPdf(res, await this.reports.formNPdf(t, q.from, q.to));
  }

  @Get('board')
  @RequirePermission('agri.register.read')
  @ApiOperation({ summary: 'Stock and rate board: opening stock and price of each fertilizer' })
  board(@Tenant() t: TenantContext, @Query() q: BoardQuery) {
    return this.reports.board(t, q);
  }

  @Get('board/pdf')
  @RequirePermission('agri.register.read')
  @ApiOperation({ summary: 'The stock and rate board as a PDF to print or share' })
  async boardPdf(@Tenant() t: TenantContext, @Query() q: BoardQuery, @Res() res: Response) {
    sendPdf(res, await this.reports.boardPdf(t, q));
  }

  @Get('registers/seeds')
  @RequirePermission('agri.register.read')
  @ApiOperation({ summary: 'Monthly seed stock statement by crop and variety' })
  seeds(@Tenant() t: TenantContext, @Query() q: MonthQuery) {
    return this.reports.seedStatement(t, q.month);
  }

  @Get('registers/seeds/pdf')
  @RequirePermission('agri.register.read')
  @ApiOperation({ summary: 'The monthly seed statement as a PDF' })
  async seedsPdf(@Tenant() t: TenantContext, @Query() q: MonthQuery, @Res() res: Response) {
    sendPdf(res, await this.reports.seedStatementPdf(t, q.month));
  }

  @Get('registers/pesticide-dealers')
  @RequirePermission('agri.register.read')
  @ApiOperation({ summary: 'Pesticide sales to dealers and bulk buyers, with batch' })
  dealers(@Tenant() t: TenantContext, @Query() q: DateRangeQuery) {
    return this.reports.dealerRegister(t, q.from, q.to);
  }

  @Get('registers/pesticide-dealers/pdf')
  @RequirePermission('agri.register.read')
  @ApiOperation({ summary: 'Pesticide dealer sales as a PDF' })
  async dealersPdf(@Tenant() t: TenantContext, @Query() q: DateRangeQuery, @Res() res: Response) {
    sendPdf(res, await this.reports.dealerRegisterPdf(t, q.from, q.to));
  }

  @Get('reports/expiry')
  @RequirePermission('agri.register.read')
  @ApiOperation({
    summary: 'Expired or expiring stock with the date it can go back to the company',
  })
  expiry(@Tenant() t: TenantContext, @Query() q: ExpiryQuery) {
    return this.reports.expiry(t, q.months ?? 0);
  }

  @Get('reports/written-off')
  @RequirePermission('agri.register.read')
  @ApiOperation({ summary: 'Stock written off or sent back to a supplier in a period' })
  writtenOff(@Tenant() t: TenantContext, @Query() q: DateRangeQuery) {
    return this.reports.writtenOff(t, q.from, q.to);
  }

  @Get('reports/batches')
  @RequirePermission('agri.register.read')
  @ApiOperation({ summary: 'Batch-wise stock: product, batch, expiry, MRP, quantity, cost' })
  batches(@Tenant() t: TenantContext) {
    return this.reports.batchStock(t);
  }

  @Get('reports/purchases')
  @RequirePermission('agri.register.read')
  @ApiOperation({ summary: 'Purchase register with supplier licence, bill, batch and expiry' })
  purchases(@Tenant() t: TenantContext, @Query() q: DateRangeQuery) {
    return this.reports.purchases(t, q.from, q.to);
  }

  @Get('reports/gst')
  @RequirePermission('agri.register.read')
  @ApiOperation({ summary: 'Sales by GST rate and HSN (0 / 5 / 12 / 18 %)' })
  gst(@Tenant() t: TenantContext, @Query() q: DateRangeQuery) {
    return this.reports.gst(t, q.from, q.to);
  }

  @Get('insights')
  @RequirePermission('agri.register.read')
  @ApiOperation({
    summary: 'Season insights: sales, top items and crops, payment mix, credit, expiry',
  })
  insights(@Tenant() t: TenantContext, @Query() q: InsightsQuery) {
    return this.reports.insights(t, q.days ?? 7);
  }

  // ---- PoS stock check
  @Get('pos-check')
  @RequirePermission('agri.register.read')
  @ApiOperation({ summary: 'Subsidised fertilizers with our stock and the last PoS check' })
  posCheckList(@Tenant() t: TenantContext) {
    return this.reports.posCheckList(t);
  }

  @Post('pos-check')
  @RequirePermission('agri.manage')
  @ApiOperation({ summary: 'Save a PoS stock check (our stock beside the number from the PoS)' })
  posCheck(@Tenant() t: TenantContext, @Body() dto: PosCheckDto) {
    return this.reports.posCheck(t, dto);
  }

  @Get('pos-check/history')
  @RequirePermission('agri.register.read')
  @ApiOperation({ summary: 'PoS checks made in a period' })
  posChecks(@Tenant() t: TenantContext, @Query() q: PosCheckQuery) {
    return this.reports.posChecks(t, q.from, q.to, q.productId);
  }

  @Get('pos-check/history/pdf')
  @RequirePermission('agri.register.read')
  @ApiOperation({ summary: 'PoS checks as a PDF' })
  async posChecksPdf(@Tenant() t: TenantContext, @Query() q: DateRangeQuery, @Res() res: Response) {
    sendPdf(res, await this.reports.posChecksPdf(t, q.from, q.to));
  }
}
