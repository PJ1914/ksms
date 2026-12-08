import { Injectable } from '@nestjs/common';
import type { TenantContext } from '../../common/auth/auth.types';
import { PrismaService } from '../../database/prisma.service';
import { branchOf } from './sales.service';

/** How far back "sold most often" looks, and how many products it offers. */
const WINDOW_DAYS = 30;
const TOP_LIMIT = 12;

export interface QuickProduct {
  id: string;
  name: string;
  baseUnit: { id: string; code: string };
  /** Price of one base unit, or null when the product has none (it then needs the full picker). */
  basePrice: string | null;
  /** Also sold in a pack (box, bag, crate): the counter asks which unit instead of adding one base unit. */
  hasSalePacks: boolean;
}

export interface LastBillLine {
  productId: string;
  name: string;
  unitId: string;
  unitCode: string;
  /** In the unit it was sold in, as a decimal string. */
  quantity: string;
}

/**
 * Shortcuts for the counter. Read-only, branch-scoped, and never prices anything: a re-added line is priced
 * again by the bill preview and checkout, so today's prices always apply.
 */
@Injectable()
export class QuickItemsService {
  constructor(private readonly prisma: PrismaService) {}

  /** The products this branch put on the most bills in the last 30 days (still active and sellable). */
  async frequent(t: TenantContext): Promise<{ items: QuickProduct[] }> {
    const branchId = branchOf(t);
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        name: string;
        unit_id: string;
        unit_code: string;
        base_price: string | null;
        has_sale_packs: boolean;
      }[]
    >`
      SELECT p.id, p.name, u.id AS unit_id, u.code AS unit_code,
             (SELECT pr.price::text FROM product_unit_prices pr
               WHERE pr.product_id = p.id AND pr.unit_id = p.base_unit_id
                 AND pr.quantity = 1 AND pr.is_active
               LIMIT 1) AS base_price,
             EXISTS (SELECT 1 FROM product_unit_conversions c
                      WHERE c.product_id = p.id AND c.is_sale_unit
                        AND c.unit_id <> p.base_unit_id) AS has_sale_packs
      FROM sale_items i
      JOIN sales s ON s.id = i.sale_id
      JOIN products p ON p.id = i.product_id
      JOIN units_of_measurement u ON u.id = p.base_unit_id
      WHERE s.organization_id = ${t.organizationId}::uuid
        AND s.branch_id = ${branchId}::uuid
        AND s.status = 'COMPLETED'
        AND s.sold_at >= now() - make_interval(days => ${WINDOW_DAYS})
        AND p.organization_id = ${t.organizationId}::uuid
        AND p.status = 'ACTIVE' AND p.deleted_at IS NULL
      GROUP BY p.id, p.name, u.id, u.code
      ORDER BY count(DISTINCT s.id) DESC, p.name ASC, p.id ASC
      LIMIT ${TOP_LIMIT}`;
    return {
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        baseUnit: { id: r.unit_id, code: r.unit_code },
        basePrice: r.base_price,
        hasSalePacks: r.has_sale_packs,
      })),
    };
  }

  /**
   * The lines of this customer's latest completed bill in this branch, for "same as last time". Products that
   * are no longer active, or units no longer sold, are left out. Another shop's customer simply has no bill.
   */
  async lastBill(
    t: TenantContext,
    customerId: string,
  ): Promise<{
    saleId: string | null;
    saleNumber: string | null;
    soldAt: Date | null;
    lines: LastBillLine[];
  }> {
    const branchId = branchOf(t);
    const sale = await this.prisma.sale.findFirst({
      where: { organizationId: t.organizationId, branchId, customerId, status: 'COMPLETED' },
      orderBy: [{ soldAt: 'desc' }, { id: 'desc' }],
      select: { id: true, saleNumber: true, soldAt: true },
    });
    if (!sale) return { saleId: null, saleNumber: null, soldAt: null, lines: [] };
    const rows = await this.prisma.$queryRaw<
      { product_id: string; name: string; unit_id: string; unit_code: string; quantity: string }[]
    >`
      SELECT i.product_id, p.name, i.unit_id, i.unit_code_snapshot AS unit_code,
             sum(i.quantity)::text AS quantity, min(i.id::text) AS first_line
      FROM sale_items i
      JOIN products p ON p.id = i.product_id
      JOIN product_unit_conversions c ON c.product_id = i.product_id AND c.unit_id = i.unit_id
      WHERE i.sale_id = ${sale.id}::uuid
        AND i.organization_id = ${t.organizationId}::uuid
        AND p.status = 'ACTIVE' AND p.deleted_at IS NULL
        AND c.is_sale_unit
      GROUP BY i.product_id, p.name, i.unit_id, i.unit_code_snapshot
      ORDER BY first_line ASC`;
    return {
      saleId: sale.id,
      saleNumber: sale.saleNumber,
      soldAt: sale.soldAt,
      lines: rows.map((r) => ({
        productId: r.product_id,
        name: r.name,
        unitId: r.unit_id,
        unitCode: r.unit_code,
        quantity: r.quantity,
      })),
    };
  }
}
