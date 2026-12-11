import { Module } from '@nestjs/common';
import { LabelReaderController } from './label-reader.controller';
import { LabelReaderService } from './label-reader.service';

/**
 * Server fallback for reading pack labels (docs/architecture/LABEL_READER.md). Depends on no other
 * module and touches no database table.
 */
@Module({
  controllers: [LabelReaderController],
  providers: [LabelReaderService],
})
export class LabelReaderModule {}
