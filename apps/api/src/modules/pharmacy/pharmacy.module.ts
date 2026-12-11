import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { PharmacyController } from './pharmacy.controller';
import { PharmacyReportsService } from './pharmacy-reports.service';
import { PharmacySaleService } from './pharmacy-sale.service';
import { PharmacyService } from './pharmacy.service';

/**
 * Medical shop support (docs/architecture/PHARMACY.md). Reads the catalogue and inventory tables directly for
 * reports; stock still moves only through InventoryService. Sales calls PharmacySaleService from checkout.
 */
@Module({
  imports: [CatalogModule],
  controllers: [PharmacyController],
  providers: [PharmacyService, PharmacySaleService, PharmacyReportsService],
  exports: [PharmacyService, PharmacySaleService, PharmacyReportsService],
})
export class PharmacyModule {}
