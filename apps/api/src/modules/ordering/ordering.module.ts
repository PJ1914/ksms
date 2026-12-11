import { Module } from '@nestjs/common';
import { SalesModule } from '../sales/sales.module';
import { OrderingService } from './ordering.service';
import { OrdersController, PublicOrderingController } from './ordering.controller';
import { TablesService } from './tables.service';

/** Food counter ordering (docs/architecture/ORDERING.md). F6 (online payment) calls OrderingService.markPaidOnline. */
@Module({
  imports: [SalesModule],
  controllers: [PublicOrderingController, OrdersController],
  providers: [OrderingService, TablesService],
  exports: [OrderingService],
})
export class OrderingModule {}
