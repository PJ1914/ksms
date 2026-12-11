import { Module } from '@nestjs/common';
import { AgriModule } from '../agri/agri.module';
import { FoodModule } from '../food/food.module';
import { CatalogModule } from '../catalog/catalog.module';
import { CustomersModule } from '../customers/customers.module';
import { FinanceModule } from '../finance/finance.module';
import { InventoryModule } from '../inventory/inventory.module';
import { PharmacyModule } from '../pharmacy/pharmacy.module';
import { HeldBillsService } from './held-bills.service';
import { InvoicesService } from './invoices.service';
import { QuickItemsService } from './quick-items.service';
import { SaleCancellationService } from './sale-cancellation.service';
import { SaleReturnsService } from './sale-returns.service';
import { SalesController } from './sales.controller';
import { SalesReconciliationService } from './sales-reconciliation.service';
import { SalesService } from './sales.service';

/** Layer L4 (Sales): uses Catalog (prices), Inventory (stock), Customers (credit) and Finance (cashbook). */
@Module({
  imports: [
    CatalogModule,
    InventoryModule,
    CustomersModule,
    FinanceModule,
    PharmacyModule,
    AgriModule,
    FoodModule,
  ],
  controllers: [SalesController],
  exports: [SalesService],
  providers: [
    SalesService,
    SaleCancellationService,
    SaleReturnsService,
    HeldBillsService,
    InvoicesService,
    SalesReconciliationService,
    QuickItemsService,
  ],
})
export class SalesModule {}
