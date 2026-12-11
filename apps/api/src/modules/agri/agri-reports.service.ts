import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import type { TenantContext } from '../../common/auth/auth.types';
import { AppException } from '../../common/errors/app.exception';
import { DomainError } from '../../common/errors/domain.error';
import { startOfIndiaDay, todayInIndia } from '../../common/utils/dates';
import { PrismaService } from '../../database/prisma.service';
import { renderTablePdf } from '../pharmacy/domain/table-pdf';
import { PharmacyReportsService } from '../pharmacy/pharmacy-reports.service';
import type { PosCheckDto } from './agri.dto';
import { rollForward, type DayMovement } from './domain/form-n';

const branchOf = (t: TenantContext) => {
  if (!t.branchId) throw new AppException('BRANCH_REQUIRED', 'x-branch-id header is required', 400);
  return t.branchId;
};
const iso = (d: Date | string | null | undefined) =>
  d ? (typeof d === 'string' ? d : d.toISOString()).slice(0, 10) : '';
const q = (v: string | number | Decimal | null | undefined, dp = 3) =>
  new Decimal(v?.toString() ?? 0).toFixed(dp);
const clean = (v: Decimal) => v.toFixed(3).replace(/\.?0+$/, '') || '0';

/** Longest register range, so a request cannot ask for years of daily rows. */
const MAX_REGISTER_DAYS = 93;
/** In-stock movement kinds that count as "received" (from a supplier, an opening count or a correction). */
const RECEIVED = ['OPENING', 'PURCHASE_RECEIPT', 'ADJUSTMENT_IN', 'TRANSFER_IN'];
const RETURNED = ['SALE_RETURN', 'CANCELLATION_REVERSAL'];
const FERTILIZER_KINDS = ['FERTILIZER', 'MICRONUTRIENT', 'BIO_FERTILIZER'];

/**
 * Registers and reports of an agri shop. Everything is built from the stock movements, bills and purchases the
 * app already records; the only new table is the PoS stock check history. The layouts are faithful tables, not
 * the official forms: the pilot shop confirms them against its state's format before go-live.
 */
@Injectable()
export class AgriReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pharmacyReports: PharmacyReportsService,
  ) {}

  private range(from?: string, to?: string) {
    const today = todayInIndia();
    const start = from ?? `${today.slice(0, 8)}01`;
    const end = to ?? today;
    if (start > end) throw new AppException('RANGE_INVALID', 'from must not be after to', 400);
    return { from: start, to: end };
  }

  private async shopName(organizationId: string) {
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { name: true },
    });
    return org.name;
  }

  // ---------- Form N: daily fertilizer stock register (FCO) ----------

  /**
   * Per fertilizer per day: opening, received, returned by customers, sold, other out (damage, adjustment, return
   * to supplier) and closing. Built from stock movements; a day with no movement keeps the closing of the day before.
   */
  async formN(t: TenantContext, from?: string, to?: string) {
    const r = this.range(from, to);
    const days = Math.round((Date.parse(r.to) - Date.parse(r.from)) / 86_400_000) + 1;
    if (days > MAX_REGISTER_DAYS) {
      throw new DomainError('RANGE_TOO_LONG', `Choose at most ${MAX_REGISTER_DAYS} days at a time`);
    }
    const branchId = branchOf(t);
    const org = t.organizationId;
    const fromTs = startOfIndiaDay(r.from);
    const toNext = new Date(Date.parse(`${r.to}T00:00:00Z`) + 86_400_000);
    const toTs = startOfIndiaDay(toNext.toISOString().slice(0, 10));
    const [products, opening, moves] = await Promise.all([
      this.prisma.$queryRaw<{ id: string; name: string; unit: string }[]>`
        SELECT p.id, p.name, u.code AS unit
        FROM products p
        JOIN product_agri_details d ON d.product_id = p.id
        JOIN units_of_measurement u ON u.id = p.base_unit_id
        WHERE p.organization_id = ${org}::uuid AND p.deleted_at IS NULL
          AND d.kind = ANY(${FERTILIZER_KINDS})
        ORDER BY p.name`,
      this.prisma.$queryRaw<{ product_id: string; q: string }[]>`
        SELECT m.product_id, sum(m.quantity)::text AS q
        FROM stock_movements m JOIN product_agri_details d ON d.product_id = m.product_id
        WHERE m.organization_id = ${org}::uuid AND m.branch_id = ${branchId}::uuid
          AND d.kind = ANY(${FERTILIZER_KINDS}) AND m.occurred_at < ${fromTs}
        GROUP BY m.product_id`,
      this.prisma.$queryRaw<
        {
          product_id: string;
          d: Date;
          received: string;
          returned: string;
          sold: string;
          other: string;
          suppliers: string | null;
        }[]
      >`
        SELECT m.product_id, (m.occurred_at AT TIME ZONE 'Asia/Kolkata')::date AS d,
               sum(CASE WHEN m.type::text = ANY(${RECEIVED}) THEN m.quantity ELSE 0 END)::text AS received,
               sum(CASE WHEN m.type::text = ANY(${RETURNED}) THEN m.quantity ELSE 0 END)::text AS returned,
               sum(CASE WHEN m.type::text = 'SALE' THEN -m.quantity ELSE 0 END)::text AS sold,
               sum(CASE WHEN m.type::text <> 'SALE' AND m.quantity < 0 THEN -m.quantity ELSE 0 END)::text AS other,
               string_agg(DISTINCT s.name, ', ') FILTER (WHERE s.name IS NOT NULL) AS suppliers
        FROM stock_movements m
        JOIN product_agri_details d ON d.product_id = m.product_id
        LEFT JOIN purchases pu ON m.reference_type = 'PURCHASE' AND pu.id = m.reference_id
        LEFT JOIN suppliers s ON s.id = pu.supplier_id
        WHERE m.organization_id = ${org}::uuid AND m.branch_id = ${branchId}::uuid
          AND d.kind = ANY(${FERTILIZER_KINDS})
          AND m.occurred_at >= ${fromTs} AND m.occurred_at < ${toTs}
        GROUP BY 1, 2`,
    ]);
    const open = new Map(opening.map((o) => [o.product_id, new Decimal(o.q)]));
    const byProduct = new Map<string, DayMovement[]>();
    for (const m of moves) {
      const list = byProduct.get(m.product_id) ?? [];
      list.push({
        date: iso(m.d),
        received: new Decimal(m.received),
        returned: new Decimal(m.returned),
        sold: new Decimal(m.sold),
        other: new Decimal(m.other),
        suppliers: m.suppliers,
      });
      byProduct.set(m.product_id, list);
    }
    const rows = products.flatMap((p) => {
      const start = open.get(p.id) ?? new Decimal(0);
      const mv = byProduct.get(p.id) ?? [];
      // a product with no stock and no movement in the range has nothing to show
      if (start.eq(0) && mv.length === 0) return [];
      return rollForward(r.from, r.to, start, mv).map((x) => ({
        productId: p.id,
        product: p.name,
        unit: p.unit,
        date: x.date,
        opening: q(x.opening),
        received: q(x.received),
        returned: q(x.returned),
        sold: q(x.sold),
        other: q(x.other),
        closing: q(x.closing),
        suppliers: x.suppliers,
      }));
    });
    return { from: r.from, to: r.to, rows };
  }

  async formNPdf(t: TenantContext, from?: string, to?: string) {
    const d = await this.formN(t, from, to);
    const shop = await this.shopName(t.organizationId);
    const buffer = renderTablePdf({
      title: 'Daily Fertilizer Stock Register (FCO Form N)',
      subtitle: `${shop}   |   ${d.from} to ${d.to}`,
      columns: [
        { title: 'Date', width: 58 },
        { title: 'Fertilizer', width: 170 },
        { title: 'Unit', width: 34 },
        { title: 'Opening', width: 60, align: 'right' },
        { title: 'Received', width: 60, align: 'right' },
        { title: 'Returned', width: 56, align: 'right' },
        { title: 'Sold', width: 60, align: 'right' },
        { title: 'Other out', width: 56, align: 'right' },
        { title: 'Closing', width: 60, align: 'right' },
        { title: 'Received from', width: 150 },
      ],
      rows: d.rows.map((x) => [
        x.date,
        x.product,
        x.unit,
        clean(new Decimal(x.opening)),
        clean(new Decimal(x.received)),
        clean(new Decimal(x.returned)),
        clean(new Decimal(x.sold)),
        clean(new Decimal(x.other)),
        clean(new Decimal(x.closing)),
        x.suppliers ?? '',
      ]),
      footer: `${d.rows.length} lines`,
    });
    return { filename: `form-n-${d.from}-${d.to}.pdf`, buffer };
  }

  // ---------- stock and rate board (FCO clause 4) ----------

  /** Today's opening stock and selling price of each fertilizer (and seeds / pesticides when asked). */
  async board(t: TenantContext, opts: { seeds?: boolean; pesticides?: boolean } = {}) {
    const branchId = branchOf(t);
    const org = t.organizationId;
    const kinds = [
      ...FERTILIZER_KINDS,
      ...(opts.seeds ? ['SEED'] : []),
      ...(opts.pesticides ? ['PESTICIDE', 'BIO_PESTICIDE'] : []),
    ];
    const today = todayInIndia();
    const todayTs = startOfIndiaDay(today);
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        name: string;
        kind: string;
        unit: string;
        on_hand: string;
        today_net: string;
        mrp: string | null;
        mrp_factor: string | null;
        price: string | null;
      }[]
    >`
      SELECT p.id, p.name, d.kind, u.code AS unit,
             COALESCE(b.quantity_on_hand, 0)::text AS on_hand,
             COALESCE((SELECT sum(m.quantity) FROM stock_movements m
                        WHERE m.organization_id = p.organization_id AND m.branch_id = ${branchId}::uuid
                          AND m.product_id = p.id AND m.occurred_at >= ${todayTs}), 0)::text AS today_net,
             nb.mrp::text AS mrp, nb.mrp_factor::text AS mrp_factor,
             (SELECT pr.price::text FROM product_unit_prices pr
               WHERE pr.product_id = p.id AND pr.unit_id = p.base_unit_id AND pr.quantity = 1
                 AND pr.is_active LIMIT 1) AS price
      FROM products p
      JOIN product_agri_details d ON d.product_id = p.id
      JOIN units_of_measurement u ON u.id = p.base_unit_id
      LEFT JOIN inventory_balances b ON b.product_id = p.id AND b.branch_id = ${branchId}::uuid
      LEFT JOIN LATERAL (
        SELECT ib.mrp, ib.mrp_factor FROM inventory_batches ib
        WHERE ib.product_id = p.id AND ib.branch_id = ${branchId}::uuid AND ib.status = 'ACTIVE'
          AND ib.quantity_on_hand > 0 AND ib.mrp IS NOT NULL
          AND (ib.expiry_date IS NULL OR ib.expiry_date >= ${today}::date)
        ORDER BY ib.expiry_date ASC NULLS LAST, ib.received_at ASC LIMIT 1
      ) nb ON true
      WHERE p.organization_id = ${org}::uuid AND p.deleted_at IS NULL AND p.status = 'ACTIVE'
        AND d.kind = ANY(${kinds})
      ORDER BY d.kind, p.name`;
    return {
      date: today,
      rows: rows.map((r) => {
        const onHand = new Decimal(r.on_hand);
        // price of ONE base unit: the batch MRP spread over its pack, else the catalogue price
        const perBase =
          r.mrp && r.mrp_factor
            ? new Decimal(r.mrp).div(r.mrp_factor)
            : r.price
              ? new Decimal(r.price)
              : null;
        return {
          productId: r.id,
          name: r.name,
          kind: r.kind,
          unit: r.unit,
          openingStock: q(onHand.minus(r.today_net)),
          inStock: q(onHand),
          mrp: r.mrp,
          mrpPack: r.mrp_factor ? q(r.mrp_factor) : null,
          pricePerUnit: perBase ? perBase.toDecimalPlaces(2).toFixed(2) : null,
        };
      }),
    };
  }

  async boardPdf(t: TenantContext, opts: { seeds?: boolean; pesticides?: boolean } = {}) {
    const d = await this.board(t, opts);
    const shop = await this.shopName(t.organizationId);
    const buffer = renderTablePdf({
      title: 'Stock and Rate Board',
      subtitle: `${shop}   |   ${d.date}`,
      columns: [
        { title: 'Item', width: 250 },
        { title: 'Unit', width: 44 },
        { title: 'Opening stock', width: 90, align: 'right' },
        { title: 'In stock now', width: 90, align: 'right' },
        { title: 'Pack MRP', width: 80, align: 'right' },
        { title: 'Rate per unit (Rs.)', width: 120, align: 'right' },
      ],
      rows: d.rows.map((x) => [
        x.name,
        x.unit,
        clean(new Decimal(x.openingStock)),
        clean(new Decimal(x.inStock)),
        x.mrp ?? '',
        x.pricePerUnit ?? '',
      ]),
      footer: `Opening stock and prices as on ${d.date}`,
    });
    return { filename: `stock-board-${d.date}.pdf`, buffer };
  }

  // ---------- seed stock statement (monthly, by crop and variety) ----------

  async seedStatement(t: TenantContext, month?: string) {
    const m = month ?? todayInIndia().slice(0, 7);
    const from = `${m}-01`;
    const next = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 1));
    const to = new Date(next.getTime() - 86_400_000).toISOString().slice(0, 10);
    const fromTs = startOfIndiaDay(from);
    const nextTs = startOfIndiaDay(next.toISOString().slice(0, 10));
    const branchId = branchOf(t);
    const org = t.organizationId;
    const rows = await this.prisma.$queryRaw<
      {
        crop: string | null;
        variety: string | null;
        opening: string;
        purchased: string;
        sold: string;
        other: string;
        closing: string;
      }[]
    >`
      SELECT d.crop, d.variety,
        COALESCE(sum(m.quantity) FILTER (WHERE m.occurred_at < ${fromTs}), 0)::text AS opening,
        COALESCE(sum(m.quantity) FILTER (WHERE m.occurred_at >= ${fromTs} AND m.occurred_at < ${nextTs}
          AND m.type::text = ANY(${[...RECEIVED, ...RETURNED]})), 0)::text AS purchased,
        COALESCE(sum(-m.quantity) FILTER (WHERE m.occurred_at >= ${fromTs} AND m.occurred_at < ${nextTs}
          AND m.type::text = 'SALE'), 0)::text AS sold,
        COALESCE(sum(-m.quantity) FILTER (WHERE m.occurred_at >= ${fromTs} AND m.occurred_at < ${nextTs}
          AND m.type::text <> 'SALE' AND m.quantity < 0), 0)::text AS other,
        COALESCE(sum(m.quantity) FILTER (WHERE m.occurred_at < ${nextTs}), 0)::text AS closing
      FROM product_agri_details d
      JOIN stock_movements m ON m.product_id = d.product_id
      WHERE d.organization_id = ${org}::uuid AND d.kind = 'SEED'
        AND m.organization_id = ${org}::uuid AND m.branch_id = ${branchId}::uuid
      GROUP BY d.crop, d.variety
      HAVING COALESCE(sum(m.quantity) FILTER (WHERE m.occurred_at < ${nextTs}), 0) <> 0
          OR COALESCE(sum(m.quantity) FILTER (WHERE m.occurred_at >= ${fromTs} AND m.occurred_at < ${nextTs}), 0) <> 0
      ORDER BY d.crop, d.variety`;
    return {
      month: m,
      from,
      to,
      rows: rows.map((x) => ({
        crop: x.crop ?? '',
        variety: x.variety ?? '',
        opening: q(x.opening),
        purchased: q(x.purchased),
        sold: q(x.sold),
        other: q(x.other),
        closing: q(x.closing),
      })),
    };
  }

  async seedStatementPdf(t: TenantContext, month?: string) {
    const d = await this.seedStatement(t, month);
    const shop = await this.shopName(t.organizationId);
    const buffer = renderTablePdf({
      title: 'Monthly Seed Stock Statement',
      subtitle: `${shop}   |   ${d.month}`,
      columns: [
        { title: 'Crop', width: 130 },
        { title: 'Variety', width: 170 },
        { title: 'Opening', width: 80, align: 'right' },
        { title: 'Purchased', width: 80, align: 'right' },
        { title: 'Sold', width: 80, align: 'right' },
        { title: 'Other out', width: 80, align: 'right' },
        { title: 'Closing', width: 80, align: 'right' },
      ],
      rows: d.rows.map((x) => [
        x.crop,
        x.variety,
        clean(new Decimal(x.opening)),
        clean(new Decimal(x.purchased)),
        clean(new Decimal(x.sold)),
        clean(new Decimal(x.other)),
        clean(new Decimal(x.closing)),
      ]),
      footer: `${d.rows.length} varieties (quantities in the product's base unit)`,
    });
    return { filename: `seed-statement-${d.month}.pdf`, buffer };
  }

  // ---------- pesticide sales to dealers and bulk buyers ----------

  async dealerRegister(t: TenantContext, from?: string, to?: string) {
    const r = this.range(from, to);
    const rows = await this.prisma.$queryRaw<
      {
        d: Date;
        bill: string;
        dealer: string;
        licence: string | null;
        product: string;
        batch: string | null;
        expiry: Date | null;
        qty: string;
        unit: string;
        rate: string;
        total: string;
      }[]
    >`
      SELECT (s.sold_at AT TIME ZONE 'Asia/Kolkata')::date AS d, s.sale_number AS bill,
             c.name AS dealer, c.dealer_licence_no AS licence, si.product_name_snapshot AS product,
             si.batch_number_snapshot AS batch, si.expiry_snapshot AS expiry,
             si.quantity::text AS qty, si.unit_code_snapshot AS unit,
             si.unit_price::text AS rate, si.line_total::text AS total
      FROM sale_items si
      JOIN sales s ON s.id = si.sale_id
      JOIN customers c ON c.id = s.customer_id
      JOIN product_agri_details d ON d.product_id = si.product_id
      WHERE s.organization_id = ${t.organizationId}::uuid AND s.branch_id = ${branchOf(t)}::uuid
        AND s.status = 'COMPLETED' AND c.is_dealer = true
        AND d.kind IN ('PESTICIDE', 'BIO_PESTICIDE')
        AND (s.sold_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN ${r.from}::date AND ${r.to}::date
      ORDER BY s.sold_at, s.sale_number, si.id
      LIMIT 3000`;
    return {
      from: r.from,
      to: r.to,
      rows: rows.map((x) => ({
        date: iso(x.d),
        billNumber: x.bill,
        dealer: x.dealer,
        dealerLicenceNo: x.licence,
        product: x.product,
        batchNumber: x.batch,
        expiry: iso(x.expiry) || null,
        quantity: q(x.qty),
        unit: x.unit,
        rate: q(x.rate, 2),
        total: q(x.total, 2),
      })),
    };
  }

  async dealerRegisterPdf(t: TenantContext, from?: string, to?: string) {
    const d = await this.dealerRegister(t, from, to);
    const shop = await this.shopName(t.organizationId);
    const buffer = renderTablePdf({
      title: 'Pesticide Sales to Dealers and Bulk Buyers',
      subtitle: `${shop}   |   ${d.from} to ${d.to}`,
      columns: [
        { title: 'Date', width: 56 },
        { title: 'Bill', width: 70 },
        { title: 'Dealer', width: 130 },
        { title: 'Dealer licence', width: 100 },
        { title: 'Pesticide', width: 150 },
        { title: 'Batch', width: 60 },
        { title: 'Qty', width: 44, align: 'right' },
        { title: 'Unit', width: 36 },
        { title: 'Rate', width: 56, align: 'right' },
        { title: 'Total', width: 60, align: 'right' },
      ],
      rows: d.rows.map((x) => [
        x.date,
        x.billNumber,
        x.dealer,
        x.dealerLicenceNo ?? '',
        x.product,
        x.batchNumber ?? '',
        clean(new Decimal(x.quantity)),
        x.unit,
        x.rate,
        x.total,
      ]),
      footer: `${d.rows.length} lines`,
    });
    return { filename: `pesticide-dealer-sales-${d.from}-${d.to}.pdf`, buffer };
  }

  // ---------- expiry register (what expired, and what was written off or returned) ----------

  /**
   * Expired and near-expiry stock by batch (same engine as the medical expiry report) with the date it can still
   * go back to the company, taken from the supplier's return window. `returnBy` is null when the supplier has no
   * window set; `returnOpen` says whether that date is still ahead.
   */
  async expiry(t: TenantContext, months = 0) {
    const base = await this.pharmacyReports.expiry(t, months);
    const today = todayInIndia();
    const ids = [...new Set(base.rows.map((r) => r.productId))];
    if (ids.length === 0) return { ...base, rows: [] };
    const agri = await this.prisma.productAgriDetails.findMany({
      where: { organizationId: t.organizationId, productId: { in: ids } },
      select: { productId: true, kind: true },
    });
    const isAgri = new Set(agri.map((a) => a.productId));
    const windows = await this.prisma.$queryRaw<
      { product_id: string; batch_number: string; win: number | null }[]
    >`
      SELECT DISTINCT ON (pi.product_id, pi.batch_number) pi.product_id, pi.batch_number,
             s.return_window_days AS win
      FROM purchase_items pi
      JOIN purchases pu ON pu.id = pi.purchase_id AND pu.status <> 'CANCELLED'
      JOIN suppliers s ON s.id = pu.supplier_id
      WHERE pu.organization_id = ${t.organizationId}::uuid AND pu.branch_id = ${branchOf(t)}::uuid
        AND pi.product_id = ANY(${ids}::uuid[])
      ORDER BY pi.product_id, pi.batch_number, pu.purchase_date DESC`;
    const win = new Map(windows.map((w) => [`${w.product_id}:${w.batch_number}`, w.win]));
    const rows = base.rows
      .filter((r) => isAgri.has(r.productId))
      .map((r) => {
        const w = win.get(`${r.productId}:${r.batchNumber}`) ?? null;
        const by = w === null ? null : addDays(r.expiry, -w);
        return { ...r, returnWindowDays: w, returnBy: by, returnOpen: by !== null && by >= today };
      });
    return { ...base, rows };
  }

  /** What was written off or sent back in a period: expiry, damage and returns to the supplier, by batch. */
  async writtenOff(t: TenantContext, from?: string, to?: string) {
    const r = this.range(from, to);
    const fromTs = startOfIndiaDay(r.from);
    const toTs = startOfIndiaDay(iso(new Date(Date.parse(`${r.to}T00:00:00Z`) + 86_400_000)));
    const rows = await this.prisma.$queryRaw<
      {
        d: Date;
        product: string;
        batch: string | null;
        expiry: Date | null;
        type: string;
        qty: string;
        reason: string | null;
      }[]
    >`
      SELECT (m.occurred_at AT TIME ZONE 'Asia/Kolkata')::date AS d, p.name AS product,
             b.batch_number AS batch, b.expiry_date AS expiry, m.type::text AS type,
             (-m.quantity)::text AS qty, m.reason
      FROM stock_movements m
      JOIN products p ON p.id = m.product_id
      JOIN product_agri_details d ON d.product_id = m.product_id
      LEFT JOIN inventory_batches b ON b.id = m.batch_id
      WHERE m.organization_id = ${t.organizationId}::uuid AND m.branch_id = ${branchOf(t)}::uuid
        AND m.type::text IN ('EXPIRY', 'DAMAGE', 'PURCHASE_RETURN')
        AND m.occurred_at >= ${fromTs} AND m.occurred_at < ${toTs}
      ORDER BY m.occurred_at, p.name
      LIMIT 3000`;
    return {
      from: r.from,
      to: r.to,
      rows: rows.map((x) => ({
        date: iso(x.d),
        product: x.product,
        batchNumber: x.batch,
        expiry: iso(x.expiry) || null,
        what:
          x.type === 'EXPIRY'
            ? 'Written off (expired)'
            : x.type === 'DAMAGE'
              ? 'Written off (damaged)'
              : 'Returned to supplier',
        quantity: q(x.qty),
        reason: x.reason,
      })),
    };
  }

  // ---------- PoS stock check ----------

  /** Subsidised fertilizers with our stock now and the last check made, for the PoS check screen. */
  async posCheckList(t: TenantContext) {
    const branchId = branchOf(t);
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        name: string;
        unit: string;
        on_hand: string;
        last_date: Date | null;
        last_pos: string | null;
        last_diff: string | null;
      }[]
    >`
      SELECT p.id, p.name, u.code AS unit, COALESCE(b.quantity_on_hand, 0)::text AS on_hand,
             lc.check_date AS last_date, lc.pos_quantity::text AS last_pos, lc.difference::text AS last_diff
      FROM products p
      JOIN product_agri_details d ON d.product_id = p.id AND d.is_subsidised = true
      JOIN units_of_measurement u ON u.id = p.base_unit_id
      LEFT JOIN inventory_balances b ON b.product_id = p.id AND b.branch_id = ${branchId}::uuid
      LEFT JOIN LATERAL (
        SELECT c.check_date, c.pos_quantity, c.difference FROM pos_stock_checks c
        WHERE c.product_id = p.id AND c.branch_id = ${branchId}::uuid
        ORDER BY c.created_at DESC LIMIT 1
      ) lc ON true
      WHERE p.organization_id = ${t.organizationId}::uuid AND p.deleted_at IS NULL AND p.status = 'ACTIVE'
      ORDER BY p.name`;
    return rows.map((x) => ({
      productId: x.id,
      name: x.name,
      unit: x.unit,
      appQuantity: q(x.on_hand),
      lastCheckDate: iso(x.last_date) || null,
      lastPosQuantity: x.last_pos === null ? null : q(x.last_pos),
      lastDifference: x.last_diff === null ? null : q(x.last_diff),
    }));
  }

  /**
   * Saves one check: our stock now beside the number from the PoS machine. A check can never be edited; a wrong
   * one is followed by a new check. Only subsidised fertilizers can be checked.
   */
  async posCheck(t: TenantContext, dto: PosCheckDto) {
    const branchId = branchOf(t);
    const product = await this.prisma.product.findFirst({
      where: {
        id: dto.productId,
        organizationId: t.organizationId,
        deletedAt: null,
        agriDetails: { isSubsidised: true },
      },
      select: { id: true, name: true },
    });
    if (!product) {
      throw new DomainError(
        'NOT_SUBSIDISED',
        'Only a subsidised fertilizer can be checked against the PoS',
      );
    }
    const today = todayInIndia();
    if (dto.checkDate && dto.checkDate > today) {
      throw new DomainError('CHECK_DATE_INVALID', 'The check date cannot be in the future');
    }
    const bal = await this.prisma.inventoryBalance.findFirst({
      where: { organizationId: t.organizationId, branchId, productId: dto.productId },
      select: { quantityOnHand: true },
    });
    const app = new Decimal(bal?.quantityOnHand.toString() ?? 0);
    const pos = new Decimal(dto.posQuantity);
    const row = await this.prisma.posStockCheck.create({
      data: {
        organizationId: t.organizationId,
        branchId,
        productId: product.id,
        productName: product.name,
        checkDate: new Date(`${dto.checkDate ?? today}T00:00:00Z`),
        appQuantity: app.toFixed(3),
        posQuantity: pos.toFixed(3),
        difference: pos.minus(app).toFixed(3),
        note: dto.note ?? null,
        createdById: t.userId,
      },
    });
    return {
      id: row.id,
      productName: product.name,
      appQuantity: app.toFixed(3),
      posQuantity: pos.toFixed(3),
      difference: pos.minus(app).toFixed(3),
      matches: pos.eq(app),
    };
  }

  async posChecks(t: TenantContext, from?: string, to?: string, productId?: string) {
    const r = this.range(from, to);
    const rows = await this.prisma.posStockCheck.findMany({
      where: {
        organizationId: t.organizationId,
        branchId: branchOf(t),
        checkDate: { gte: new Date(`${r.from}T00:00:00Z`), lte: new Date(`${r.to}T00:00:00Z`) },
        ...(productId ? { productId } : {}),
      },
      orderBy: [{ checkDate: 'desc' }, { createdAt: 'desc' }],
      take: 500,
    });
    return {
      from: r.from,
      to: r.to,
      rows: rows.map((c) => ({
        id: c.id,
        date: iso(c.checkDate),
        productId: c.productId,
        productName: c.productName,
        appQuantity: c.appQuantity.toString(),
        posQuantity: c.posQuantity.toString(),
        difference: c.difference.toString(),
        note: c.note,
      })),
    };
  }

  async posChecksPdf(t: TenantContext, from?: string, to?: string) {
    const d = await this.posChecks(t, from, to);
    const shop = await this.shopName(t.organizationId);
    const buffer = renderTablePdf({
      title: 'PoS Stock Check',
      subtitle: `${shop}   |   ${d.from} to ${d.to}`,
      columns: [
        { title: 'Date', width: 60 },
        { title: 'Fertilizer', width: 220 },
        { title: 'App stock', width: 80, align: 'right' },
        { title: 'PoS stock', width: 80, align: 'right' },
        { title: 'Difference', width: 80, align: 'right' },
        { title: 'Note', width: 220 },
      ],
      rows: d.rows.map((x) => [
        x.date,
        x.productName,
        clean(new Decimal(x.appQuantity)),
        clean(new Decimal(x.posQuantity)),
        clean(new Decimal(x.difference)),
        x.note ?? '',
      ]),
      footer: `${d.rows.length} checks`,
    });
    return { filename: `pos-check-${d.from}-${d.to}.pdf`, buffer };
  }

  // ---------- GST and insights (shared with the medical reports) ----------

  gst(t: TenantContext, from?: string, to?: string) {
    return this.pharmacyReports.gstByRate(t, from, to);
  }

  batchStock(t: TenantContext) {
    return this.pharmacyReports.batchStock(t);
  }

  purchases(t: TenantContext, from?: string, to?: string) {
    return this.pharmacyReports.purchaseRegister(t, from, to);
  }

  /**
   * Season insights: the shared sales / top items / payment mix / expiry bands, plus the crops that sold the
   * most and how much credit was given versus collected in the period.
   */
  async insights(t: TenantContext, days = 7) {
    const base = await this.pharmacyReports.insights(t, days);
    const branchId = branchOf(t);
    const org = t.organizationId;
    const fromTs = startOfIndiaDay(base.from);
    const endTs = startOfIndiaDay(iso(new Date(Date.parse(`${base.to}T00:00:00Z`) + 86_400_000)));
    const [crops, credit, collected] = await Promise.all([
      this.prisma.$queryRaw<{ crop: string; revenue: string }[]>`
        SELECT crop, sum(rev)::text AS revenue FROM (
          SELECT unnest(CASE WHEN cardinality(d.crops_used_for) > 0 THEN d.crops_used_for
                             WHEN d.crop IS NOT NULL THEN ARRAY[d.crop] ELSE ARRAY[]::text[] END) AS crop,
                 si.line_total AS rev
          FROM sale_items si
          JOIN sales s ON s.id = si.sale_id
          JOIN product_agri_details d ON d.product_id = si.product_id
          WHERE s.organization_id = ${org}::uuid AND s.branch_id = ${branchId}::uuid
            AND s.status = 'COMPLETED' AND s.sold_at >= ${fromTs} AND s.sold_at < ${endTs}
        ) x GROUP BY crop ORDER BY sum(rev) DESC LIMIT 6`,
      this.prisma.$queryRaw<{ v: string | null }[]>`
        SELECT sum(credit_amount)::text AS v FROM sales
        WHERE organization_id = ${org}::uuid AND branch_id = ${branchId}::uuid AND status = 'COMPLETED'
          AND sold_at >= ${fromTs} AND sold_at < ${endTs}`,
      this.prisma.$queryRaw<{ v: string | null }[]>`
        SELECT sum(-amount)::text AS v FROM customer_ledger_entries
        WHERE organization_id = ${org}::uuid AND entry_type::text = 'PAYMENT'
          AND occurred_at >= ${fromTs} AND occurred_at < ${endTs}`,
    ]);
    return {
      ...base,
      topItems: base.topMedicines,
      topCrops: crops.map((c) => ({ crop: c.crop, revenue: new Decimal(c.revenue).toFixed(2) })),
      credit: {
        given: new Decimal(credit[0]?.v ?? 0).toFixed(2),
        collected: new Decimal(collected[0]?.v ?? 0).toFixed(2),
      },
    };
  }
}

function addDays(date: string, delta: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + delta * 86_400_000).toISOString().slice(0, 10);
}
