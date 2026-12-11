import { Injectable } from '@nestjs/common';
import { FOOD_STARTER_RECIPES } from '@ksms/constants';
import Decimal from 'decimal.js';
import { AppException } from '../../common/errors/app.exception';
import type { Db } from '../../database/db.types';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  deductionsFor,
  foodCost,
  margin,
  type Deduction,
  type RecipeLine,
  type UnitFactors,
} from './domain/recipe-rules';
import type { PutRecipeDto } from './food.dto';

interface Meta {
  correlationId?: string;
  ipAddress?: string;
}

const d = (v: { toString(): string }) => new Decimal(v.toString());

/** One bill line of a menu item, to work out what raw stock it uses. */
export interface MenuSaleLine {
  /** Opaque: handed back on each deduction so the caller can tie it to the bill line. */
  key: string;
  productId: string;
  unitId: string;
  /** Servings sold, in the unit the dish was sold in. */
  quantity: Decimal;
}

export interface RecipeDeduction extends Deduction {
  key: string;
}

/**
 * Recipes: the raw stock one serving of a menu item uses, per option (plate or single). Only confirmed quantities
 * are stored. Selling a menu item takes its recipe out of raw stock inside the sale's transaction (SalesService).
 */
@Injectable()
export class RecipeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** For each raw product: its units and `factorToBase` (the base unit is 1). */
  private async factors(db: Db, organizationId: string, productIds: string[]) {
    const rows = await db.product.findMany({
      where: { id: { in: [...new Set(productIds)] }, organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        kind: true,
        status: true,
        baseUnitId: true,
        baseUnit: { select: { code: true } },
        conversions: {
          select: {
            unitId: true,
            factorToBase: true,
            unit: { select: { code: true, name: true } },
          },
        },
      },
    });
    const out = new Map<
      string,
      {
        name: string;
        kind: string;
        status: string;
        baseUnitCode: string;
        factors: UnitFactors;
        units: { id: string; code: string; name: string }[];
      }
    >();
    for (const p of rows) {
      const f: UnitFactors = new Map([[p.baseUnitId, new Decimal(1)]]);
      const units = [{ id: p.baseUnitId, code: p.baseUnit.code, name: p.baseUnit.code }];
      for (const c of p.conversions) {
        f.set(c.unitId, d(c.factorToBase));
        if (!units.some((u) => u.id === c.unitId)) {
          units.push({ id: c.unitId, code: c.unit.code, name: c.unit.name });
        }
      }
      out.set(p.id, {
        name: p.name,
        kind: p.kind,
        status: p.status,
        baseUnitCode: p.baseUnit.code,
        factors: f,
        units,
      });
    }
    return out;
  }

  private async menuItem(db: Db, organizationId: string, id: string) {
    const p = await db.product.findFirst({
      where: { id, organizationId, kind: 'MENU_ITEM', deletedAt: null },
      select: {
        id: true,
        name: true,
        prices: { where: { isActive: true, quantity: 1 }, select: { unitId: true, price: true } },
        conversions: { select: { unitId: true, unit: { select: { code: true, name: true } } } },
      },
    });
    if (!p) throw new AppException('NOT_FOUND', 'Menu item not found', 404);
    const unit = new Map(p.conversions.map((c) => [c.unitId, c.unit]));
    const options = p.prices.map((x) => ({
      unitId: x.unitId,
      code: unit.get(x.unitId)?.code ?? '',
      label: unit.get(x.unitId)?.code === 'PCS' ? 'Regular' : (unit.get(x.unitId)?.name ?? ''),
      price: d(x.price).toFixed(2),
    }));
    return { id: p.id, name: p.name, options };
  }

  async get(organizationId: string, branchId: string, menuId: string) {
    const item = await this.menuItem(this.prisma, organizationId, menuId);
    const lines = await this.prisma.menuRecipeLine.findMany({
      where: { organizationId, menuProductId: menuId },
      orderBy: { createdAt: 'asc' },
    });
    const raw = await this.factors(
      this.prisma,
      organizationId,
      lines.map((l) => l.rawProductId),
    );
    const balances = await this.prisma.inventoryBalance.findMany({
      where: { organizationId, branchId, productId: { in: lines.map((l) => l.rawProductId) } },
      select: { productId: true, averageCost: true },
    });
    const avg = new Map(balances.map((b) => [b.productId, d(b.averageCost)]));
    const unitCode = (rawId: string, unitId: string) =>
      raw.get(rawId)?.units.find((u) => u.id === unitId)?.code ?? '';

    const options = item.options.map((o) => {
      const mine = lines.filter((l) => l.optionUnitId === o.unitId);
      const rl: RecipeLine[] = mine
        .filter((l) => raw.has(l.rawProductId))
        .map((l) => ({
          rawProductId: l.rawProductId,
          rawUnitId: l.rawUnitId,
          quantity: d(l.quantity),
        }));
      const cost = foodCost(
        rl,
        (id) => raw.get(id)!.factors,
        (id) => avg.get(id) ?? null,
      );
      return {
        unitId: o.unitId,
        label: o.label,
        price: o.price,
        lines: mine.map((l) => ({
          rawProductId: l.rawProductId,
          name: raw.get(l.rawProductId)?.name ?? '',
          unitId: l.rawUnitId,
          unitCode: unitCode(l.rawProductId, l.rawUnitId),
          quantity: d(l.quantity).toFixed(3),
        })),
        confirmed: mine.length > 0,
        foodCost: mine.length > 0 ? cost.cost : null,
        foodCostComplete: cost.complete,
        margin: mine.length > 0 ? margin(o.price, cost.cost) : null,
      };
    });
    return {
      menuItemId: item.id,
      name: item.name,
      options,
      suggestions: await this.suggestions(organizationId, item),
    };
  }

  /**
   * The starter recipe for this dish, matched to the shop's own raw items by name. These are guesses: "Not
   * confirmed" until the owner saves them. Nothing here is stored or used for stock.
   */
  private async suggestions(
    organizationId: string,
    item: { name: string; options: { unitId: string; code: string }[] },
  ) {
    const wanted = FOOD_STARTER_RECIPES.filter(
      (r) => r.name.toLowerCase() === item.name.toLowerCase(),
    );
    if (wanted.length === 0) return [];
    const stock = await this.prisma.product.findMany({
      where: { organizationId, kind: 'STOCK', deletedAt: null, status: 'ACTIVE' },
      select: { id: true, name: true },
      take: 2000,
    });
    const info = await this.factors(
      this.prisma,
      organizationId,
      stock.map((s) => s.id),
    );
    return wanted.flatMap((r) => {
      const option = r.option ? item.options.find((o) => o.code === r.option) : item.options[0];
      if (!option) return [];
      return [
        {
          optionUnitId: option.unitId,
          confirmed: false,
          ingredients: r.ingredients.map((i) => {
            const hit = stock.find((s) => s.name.toLowerCase().includes(i.raw.toLowerCase()));
            const unit = hit ? info.get(hit.id)?.units.find((u) => u.code === i.unit) : undefined;
            return {
              raw: i.raw,
              quantity: i.quantity,
              unit: i.unit,
              rawProductId: hit && unit ? hit.id : null,
              rawUnitId: hit && unit ? unit.id : null,
            };
          }),
        },
      ];
    });
  }

  /** Replaces the whole recipe of a menu item. Everything is checked against THIS shop before anything is written. */
  async put(
    organizationId: string,
    actorId: string,
    menuId: string,
    dto: PutRecipeDto,
    meta: Meta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const item = await this.menuItem(tx, organizationId, menuId);
      const optionIds = new Set(item.options.map((o) => o.unitId));
      const rawIds = dto.options.flatMap((o) => o.lines.map((l) => l.rawProductId));
      const raw = await this.factors(tx, organizationId, rawIds);

      const seen = new Set<string>();
      const rows: {
        organizationId: string;
        menuProductId: string;
        optionUnitId: string;
        rawProductId: string;
        rawUnitId: string;
        quantity: string;
      }[] = [];
      for (const o of dto.options) {
        if (!optionIds.has(o.unitId)) {
          throw new AppException('VALIDATION_ERROR', 'That option is not sold for this item', 422);
        }
        for (const l of o.lines) {
          const p = raw.get(l.rawProductId);
          if (!p) throw new AppException('NOT_FOUND', 'Raw item not found', 404);
          if (l.rawProductId === menuId || p.kind !== 'STOCK') {
            throw new AppException(
              'RECIPE_NEEDS_RAW_STOCK',
              `${p.name} is a menu item. A recipe uses raw stock only`,
              422,
            );
          }
          if (p.status !== 'ACTIVE') {
            throw new AppException('VALIDATION_ERROR', `${p.name} is not active`, 422);
          }
          if (!p.factors.has(l.unitId)) {
            throw new AppException('VALIDATION_ERROR', `${p.name} is not kept in that unit`, 422);
          }
          if (!new Decimal(l.quantity).gt(0)) {
            throw new AppException('VALIDATION_ERROR', 'Quantity must be more than 0', 422);
          }
          const key = `${o.unitId}:${l.rawProductId}`;
          if (seen.has(key)) {
            throw new AppException(
              'VALIDATION_ERROR',
              `${p.name} is listed twice for one option`,
              422,
            );
          }
          seen.add(key);
          rows.push({
            organizationId,
            menuProductId: menuId,
            optionUnitId: o.unitId,
            rawProductId: l.rawProductId,
            rawUnitId: l.unitId,
            quantity: new Decimal(l.quantity).toFixed(3),
          });
        }
      }
      await tx.menuRecipeLine.deleteMany({ where: { organizationId, menuProductId: menuId } });
      if (rows.length) await tx.menuRecipeLine.createMany({ data: rows });
      await this.audit.record(tx, {
        organizationId,
        actorId,
        action: 'menu_recipe.replace',
        entityType: 'product',
        entityId: menuId,
        after: { lines: rows.length },
        ...meta,
      });
      return { menuItemId: menuId, lines: rows.length };
    });
  }

  /**
   * What raw stock the menu lines of a bill take out. Called inside the sale's transaction. A dish with no
   * recipe, or lines in a unit that no longer fits, take nothing.
   */
  async deductions(
    db: Db,
    organizationId: string,
    lines: MenuSaleLine[],
  ): Promise<RecipeDeduction[]> {
    if (lines.length === 0) return [];
    const recipe = await db.menuRecipeLine.findMany({
      where: {
        organizationId,
        menuProductId: { in: [...new Set(lines.map((l) => l.productId))] },
      },
    });
    if (recipe.length === 0) return [];
    const raw = await this.factors(
      db,
      organizationId,
      recipe.map((r) => r.rawProductId),
    );
    const out: RecipeDeduction[] = [];
    for (const l of lines) {
      const mine: RecipeLine[] = recipe
        .filter(
          (r) =>
            r.menuProductId === l.productId &&
            r.optionUnitId === l.unitId &&
            raw.has(r.rawProductId),
        )
        .map((r) => ({
          rawProductId: r.rawProductId,
          rawUnitId: r.rawUnitId,
          quantity: d(r.quantity),
        }));
      for (const x of deductionsFor(mine, (id) => raw.get(id)!.factors, l.quantity)) {
        out.push({ ...x, key: l.key });
      }
    }
    return out;
  }

  /** Raw items below zero at this branch: the Home warning ("Potato went below zero. Did you enter today's purchase?"). */
  async warnings(organizationId: string, branchId: string) {
    const rows = await this.prisma.inventoryBalance.findMany({
      where: {
        organizationId,
        branchId,
        quantityOnHand: { lt: 0 },
        product: { kind: 'STOCK', deletedAt: null },
        // only raw items a recipe uses: other negative stock is the shop's own business
      },
      select: {
        productId: true,
        quantityOnHand: true,
        product: { select: { name: true, baseUnit: { select: { code: true } } } },
      },
      orderBy: { quantityOnHand: 'asc' },
      take: 50,
    });
    const used = new Set(
      (
        await this.prisma.menuRecipeLine.findMany({
          where: { organizationId, rawProductId: { in: rows.map((r) => r.productId) } },
          select: { rawProductId: true },
        })
      ).map((r) => r.rawProductId),
    );
    return rows
      .filter((r) => used.has(r.productId))
      .map((r) => ({
        productId: r.productId,
        name: r.product.name,
        onHand: d(r.quantityOnHand).toFixed(3),
        unit: r.product.baseUnit.code,
        message: `${r.product.name} went below zero. Did you enter today's purchase?`,
      }));
  }
}
