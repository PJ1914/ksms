import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import type { TenantContext } from '../../common/auth/auth.types';
import { RequirePermission, Tenant } from '../../common/auth/decorators';
import { MedicineCatalogueService } from './medicine-catalogue.service';

export class CatalogueSearchQuery {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(80)
  q!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number;
}

/** Shared medicine catalogue (ADR-002): look up a medicine to fill the New medicine form. Read-only. */
@ApiTags('Medicine catalogue')
@ApiBearerAuth()
@Controller('medicine-catalogue')
export class MedicineCatalogueController {
  constructor(private readonly catalogue: MedicineCatalogueService) {}

  @Get('status')
  @RequirePermission('product.read')
  @ApiOperation({ summary: 'Whether the shared medicine catalogue is loaded on this server' })
  status() {
    return this.catalogue.status();
  }

  @Get('search')
  @RequirePermission('product.read')
  @ApiOperation({
    summary:
      'Find medicines by brand or salt (3+ letters): company, salts, strength, form, pack and a schedule suggestion. No prices.',
  })
  search(@Tenant() t: TenantContext, @Query() q: CatalogueSearchQuery) {
    return this.catalogue.search(t, q.q, q.limit ?? 20);
  }

  @Get(':id')
  @RequirePermission('product.read')
  @ApiOperation({ summary: 'One catalogue medicine' })
  get(@Tenant() t: TenantContext, @Param('id', ParseIntPipe) id: number) {
    return this.catalogue.get(t, id);
  }
}
