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
  CreateMedicineDto,
  DateRangeQuery,
  DrugDetailsDto,
  ExpiryReportQuery,
  ImportMedicinesDto,
  InsightsQuery,
  LicenceDto,
  MedicineSearchQuery,
  PharmacistDto,
  PharmacySettingsDto,
  PrescriberQuery,
  RegisterQuery,
  UpdateBatchDto,
  UpdateLicenceDto,
  UpdatePharmacistDto,
} from './pharmacy.dto';
import { PharmacyReportsService } from './pharmacy-reports.service';
import { PharmacyService } from './pharmacy.service';

const meta = (req: AppRequest) => ({ correlationId: req.id, ipAddress: req.ip });

@ApiTags('Pharmacy')
@ApiBearerAuth()
@ApiSecurity('branch')
@RequireBranch()
@Controller('pharmacy')
export class PharmacyController {
  constructor(
    private readonly pharmacy: PharmacyService,
    private readonly reports: PharmacyReportsService,
  ) {}

  // ---- set-up
  @Get('licences')
  @RequirePermission('product.read')
  @ApiOperation({ summary: 'Drug licences of this branch' })
  licences(@Tenant() t: TenantContext) {
    return this.pharmacy.licences(t);
  }

  @Post('licences')
  @RequirePermission('pharmacy.manage')
  @ApiOperation({ summary: 'Add a drug licence to this branch' })
  addLicence(@Tenant() t: TenantContext, @Body() dto: LicenceDto, @Req() req: AppRequest) {
    return this.pharmacy.addLicence(t, dto, meta(req));
  }

  @Patch('licences/:id')
  @RequirePermission('pharmacy.manage')
  @ApiOperation({ summary: 'Change a licence number or validity, or switch it off' })
  updateLicence(
    @Tenant() t: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLicenceDto,
    @Req() req: AppRequest,
  ) {
    return this.pharmacy.updateLicence(t, id, dto, meta(req));
  }

  @Get('pharmacists')
  @RequirePermission('product.read')
  @ApiOperation({ summary: 'Registered pharmacists of this branch' })
  pharmacists(@Tenant() t: TenantContext) {
    return this.pharmacy.pharmacists(t);
  }

  @Post('pharmacists')
  @RequirePermission('pharmacy.manage')
  @ApiOperation({ summary: 'Add a registered pharmacist' })
  addPharmacist(@Tenant() t: TenantContext, @Body() dto: PharmacistDto, @Req() req: AppRequest) {
    return this.pharmacy.addPharmacist(t, dto, meta(req));
  }

  @Patch('pharmacists/:id')
  @RequirePermission('pharmacy.manage')
  @ApiOperation({ summary: 'Edit, make default or switch off a pharmacist' })
  updatePharmacist(
    @Tenant() t: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePharmacistDto,
    @Req() req: AppRequest,
  ) {
    return this.pharmacy.updatePharmacist(t, id, dto, meta(req));
  }

  @Get('settings')
  @RequirePermission('product.read')
  @ApiOperation({ summary: 'Pharmacy settings (Schedule X on or off)' })
  settings(@Tenant() t: TenantContext) {
    return this.pharmacy.settings(t.organizationId);
  }

  @Put('settings')
  @RequirePermission('pharmacy.manage')
  @ApiOperation({ summary: 'Change pharmacy settings' })
  updateSettings(
    @Tenant() t: TenantContext,
    @Body() dto: PharmacySettingsDto,
    @Req() req: AppRequest,
  ) {
    return this.pharmacy.updateSettings(t, dto, meta(req));
  }

  @Get('home')
  @RequirePermission('stock.read')
  @ApiOperation({ summary: 'Pharmacy Home cards: expiring, expired, licence warnings' })
  home(@Tenant() t: TenantContext) {
    return this.pharmacy.home(t);
  }

  // ---- medicines
  @Get('search')
  @RequirePermission('product.read')
  @ApiOperation({
    summary: 'Find a medicine by brand, salt, SKU or barcode, with next batch and MRP',
  })
  search(@Tenant() t: TenantContext, @Query() q: MedicineSearchQuery) {
    return this.pharmacy.search(t, q.q, q.limit);
  }

  @Post('medicines')
  @RequirePermission('pharmacy.manage')
  @ApiOperation({
    summary: 'Create a medicine: product, strip/tablet units and drug details in one call',
  })
  createMedicine(
    @Tenant() t: TenantContext,
    @Body() dto: CreateMedicineDto,
    @Req() req: AppRequest,
  ) {
    return this.pharmacy.createMedicine(t, dto, meta(req));
  }

  @Post('medicines/import')
  @RequirePermission('pharmacy.manage')
  @ApiOperation({
    summary: 'Add up to 300 medicines from a pasted list; names that already exist are skipped',
  })
  importMedicines(
    @Tenant() t: TenantContext,
    @Body() dto: ImportMedicinesDto,
    @Req() req: AppRequest,
  ) {
    return this.pharmacy.importMedicines(t, dto.rows, meta(req));
  }

  @Get('catalogue')
  @RequirePermission('product.read')
  @ApiOperation({
    summary: 'Every medicine with next batch and MRP, for the offline copy on the phone',
  })
  catalogue(@Tenant() t: TenantContext) {
    return this.pharmacy.catalogue(t);
  }

  @Get('products/:productId/drug')
  @RequirePermission('product.read')
  @ApiOperation({ summary: 'Drug details of a product (null when it is not a medicine)' })
  drug(@Tenant() t: TenantContext, @Param('productId', ParseUUIDPipe) id: string) {
    return this.pharmacy.drugDetails(t, id);
  }

  @Put('products/:productId/drug')
  @RequirePermission('pharmacy.manage')
  @ApiOperation({ summary: 'Make a product a medicine / change its drug details' })
  saveDrug(
    @Tenant() t: TenantContext,
    @Param('productId', ParseUUIDPipe) id: string,
    @Body() dto: DrugDetailsDto,
    @Req() req: AppRequest,
  ) {
    return this.pharmacy.saveDrugDetails(t, id, dto, meta(req));
  }

  @Get('products/:productId/batches')
  @RequirePermission('stock.read')
  @ApiOperation({ summary: 'Batches of a medicine with expiry and MRP' })
  batches(@Tenant() t: TenantContext, @Param('productId', ParseUUIDPipe) id: string) {
    return this.pharmacy.batches(t, id);
  }

  @Patch('batches/:batchId')
  @RequirePermission('pharmacy.manage')
  @ApiOperation({ summary: 'Correct the MRP printed on a batch (a typo when it was received)' })
  updateBatch(
    @Tenant() t: TenantContext,
    @Param('batchId', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBatchDto,
    @Req() req: AppRequest,
  ) {
    return this.pharmacy.updateBatchMrp(t, id, dto, meta(req));
  }

  @Get('prescribers')
  @RequirePermission('sale.create')
  @ApiOperation({ summary: 'Doctors used before (quick pick on the prescription sheet)' })
  prescribers(@Tenant() t: TenantContext, @Query() q: PrescriberQuery) {
    return this.pharmacy.prescribers(t, q.q);
  }

  // ---- registers and reports
  @Get('registers/:register')
  @RequirePermission('pharmacy.register.read')
  @ApiOperation({ summary: 'Prescription (RX), H1 or X register for a date range' })
  register(
    @Tenant() t: TenantContext,
    @Param('register') register: string,
    @Query() q: RegisterQuery,
  ) {
    return this.reports.register(t, register.toUpperCase(), q.from, q.to, q.limit);
  }

  @Get('registers/:register/pdf')
  @RequirePermission('pharmacy.register.read')
  @ApiOperation({ summary: 'The register as a PDF' })
  async registerPdf(
    @Tenant() t: TenantContext,
    @Param('register') register: string,
    @Query() q: DateRangeQuery,
    @Res() res: Response,
  ) {
    const { filename, buffer } = await this.reports.registerPdf(
      t,
      register.toUpperCase(),
      q.from,
      q.to,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.end(buffer);
  }

  @Get('insights')
  @RequirePermission('pharmacy.register.read')
  @ApiOperation({
    summary: 'Chart data: daily sales, top medicines, payment mix, Rx vs OTC, expiry bands',
  })
  insights(@Tenant() t: TenantContext, @Query() q: InsightsQuery) {
    return this.reports.insights(t, q.days ?? 7);
  }

  @Get('reports/expiry')
  @RequirePermission('pharmacy.register.read')
  @ApiOperation({
    summary: 'Expired stock (months=0) or expiring within 1/2/3/6 months, valued at cost',
  })
  expiry(@Tenant() t: TenantContext, @Query() q: ExpiryReportQuery) {
    return this.reports.expiry(t, q.months ?? 0);
  }

  @Get('reports/batches')
  @RequirePermission('pharmacy.register.read')
  @ApiOperation({ summary: 'Batch-wise stock: product, batch, expiry, MRP, quantity, cost' })
  batchStock(@Tenant() t: TenantContext) {
    return this.reports.batchStock(t);
  }

  @Get('reports/purchases')
  @RequirePermission('pharmacy.register.read')
  @ApiOperation({
    summary: 'Purchase register with supplier licence, bill, batch and manufacturer',
  })
  purchases(@Tenant() t: TenantContext, @Query() q: DateRangeQuery) {
    return this.reports.purchaseRegister(t, q.from, q.to);
  }

  @Get('reports/gst')
  @RequirePermission('pharmacy.register.read')
  @ApiOperation({ summary: 'Sales by GST rate and HSN' })
  gst(@Tenant() t: TenantContext, @Query() q: DateRangeQuery) {
    return this.reports.gstByRate(t, q.from, q.to);
  }
}
