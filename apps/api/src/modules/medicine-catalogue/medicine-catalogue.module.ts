import { Module } from '@nestjs/common';
import { MedicineCatalogueController } from './medicine-catalogue.controller';
import { MedicineCatalogueService } from './medicine-catalogue.service';

/**
 * Shared, read-only medicine catalogue (ADR-002, docs/architecture/MEDICINE_CATALOGUE.md). Depends on no
 * other module: the app copies a picked medicine into the shop's own products through the pharmacy module.
 */
@Module({
  controllers: [MedicineCatalogueController],
  providers: [MedicineCatalogueService],
})
export class MedicineCatalogueModule {}
