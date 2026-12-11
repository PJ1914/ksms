import { Injectable } from '@nestjs/common';
import { FOOD_STARTER_MENU } from '@ksms/constants';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CategoriesService } from '../catalog/categories.service';
import { ProductsService } from '../catalog/products.service';
import type { CreateMenuItemDto } from './food.dto';

interface Meta {
  correlationId?: string;
  ipAddress?: string;
}

/**
 * Menu items of a food counter (docs/architecture/FOOD.md). A menu item is a product of kind MENU_ITEM: it has a
 * price and a sold-out switch, never a stock count. Creation reuses ProductsService so units, prices and
 * audit rules are the same as every other product.
 */
@Injectable()
export class FoodService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly products: ProductsService,
    private readonly categories: CategoriesService,
    private readonly audit: AuditService,
  ) {}

  async listMenu(organizationId: string) {
    const rows = await this.prisma.product.findMany({
      where: { organizationId, kind: 'MENU_ITEM', deletedAt: null, status: 'ACTIVE' },
      select: {
        id: true,
        name: true,
        isVeg: true,
        isAvailable: true,
        version: true,
        category: { select: { id: true, name: true } },
        prices: {
          where: { isActive: true },
          select: { price: true, unitId: true },
          orderBy: { price: 'desc' },
        },
        conversions: { select: { unitId: true, unit: { select: { code: true } } } },
      },
      orderBy: [{ category: { sortOrder: 'asc' } }, { name: 'asc' }],
    });
    return rows.map((p) => {
      const code = new Map(p.conversions.map((c) => [c.unitId, c.unit.code]));
      return {
        id: p.id,
        name: p.name,
        isVeg: p.isVeg,
        isAvailable: p.isAvailable,
        version: p.version,
        group: p.category?.name ?? null,
        options: p.prices.map((x) => ({
          unit: code.get(x.unitId) ?? null,
          price: x.price.toFixed(2),
        })),
      };
    });
  }

  async createMenuItem(
    organizationId: string,
    actorId: string,
    dto: CreateMenuItemDto,
    meta: Meta,
  ) {
    const hasOptions = (dto.options?.length ?? 0) > 0;
    if (hasOptions === (dto.price !== undefined)) {
      throw new AppException('VALIDATION_FAILED', 'Give either a price or options, not both', 422);
    }
    const name = dto.name.trim();
    const dup = await this.prisma.product.findFirst({
      where: {
        organizationId,
        kind: 'MENU_ITEM',
        deletedAt: null,
        name: { equals: name, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (dup) throw new AppException('DUPLICATE', `"${name}" is already on the menu`, 409);

    const units = await this.prisma.unitOfMeasurement.findMany({
      where: { code: { in: ['PCS', 'PLATE', 'SINGLE'] } },
      select: { id: true, code: true },
    });
    const unit = new Map(units.map((u) => [u.code, u.id]));
    const pcs = unit.get('PCS');
    if (!pcs) throw new AppException('INTERNAL', 'The PCS unit is missing', 500);
    const categoryId = (
      await this.prisma.$transaction((tx) =>
        this.categories.findOrCreateByName(tx, organizationId, actorId, dto.group.trim(), meta),
      )
    ).id;

    const options = dto.options ?? [];
    const conversions = options.map((o) => ({
      unitId: unit.get(o.unit)!,
      factorToBase: '1',
      isSaleUnit: true,
    }));
    const prices = hasOptions
      ? options.map((o) => ({ unitId: unit.get(o.unit)!, price: o.price, label: o.unit }))
      : [{ unitId: pcs, price: dto.price! }];

    return this.products.create(
      organizationId,
      actorId,
      {
        name,
        type: 'COUNT',
        baseUnitId: pcs,
        categoryId,
        kind: 'MENU_ITEM',
        isVeg: dto.isVeg,
        conversions,
        prices,
      },
      meta,
    );
  }

  /** One tap: sold out / available again. The version moves so phones pick the change up on sync. */
  async setAvailability(
    organizationId: string,
    actorId: string,
    id: string,
    isAvailable: boolean,
    meta: Meta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.product.findFirst({
        where: { id, organizationId, kind: 'MENU_ITEM', deletedAt: null },
        select: { id: true, isAvailable: true },
      });
      if (!before) throw new AppException('NOT_FOUND', 'Menu item not found', 404);
      const after = await tx.product.update({
        where: { id },
        data: { isAvailable, version: { increment: 1 } },
        select: { id: true, isAvailable: true, version: true },
      });
      await this.audit.record(tx, {
        organizationId,
        actorId,
        action: 'menu_item.availability',
        entityType: 'product',
        entityId: id,
        before: { isAvailable: before.isAvailable },
        after: { isAvailable: after.isAvailable },
        ...meta,
      });
      return after;
    });
  }

  /** Adds the starter menu. Items already on the menu (same name) are skipped, so it is safe to run twice. */
  async importStarterMenu(organizationId: string, actorId: string, meta: Meta) {
    let added = 0;
    let skipped = 0;
    for (const item of FOOD_STARTER_MENU) {
      try {
        await this.createMenuItem(
          organizationId,
          actorId,
          {
            name: item.name,
            group: item.group,
            isVeg: true, // the starter menu is all vegetarian
            ...(item.options ? { options: item.options } : { price: item.price! }),
          },
          meta,
        );
        added++;
      } catch (e) {
        if (e instanceof AppException && e.getStatus() === 409) skipped++;
        else throw e;
      }
    }
    return { added, skipped, total: FOOD_STARTER_MENU.length };
  }
}
