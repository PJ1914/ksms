import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { PharmacyModule } from '../pharmacy/pharmacy.module';
import { AgriController } from './agri.controller';
import { AgriReportsService } from './agri-reports.service';
import { AgriSaleService } from './agri-sale.service';
import { AgriService } from './agri.service';

/**
 * Fertilizer, seeds and pesticides shop support (docs/architecture/AGRI.md). Reuses the batch-MRP billing, FEFO
 * and expiry rules of the medical engine and its generic reports. Sales calls AgriSaleService from checkout.
 */
@Module({
  imports: [CatalogModule, PharmacyModule],
  controllers: [AgriController],
  providers: [AgriService, AgriSaleService, AgriReportsService],
  exports: [AgriSaleService, AgriService],
})
export class AgriModule {}
