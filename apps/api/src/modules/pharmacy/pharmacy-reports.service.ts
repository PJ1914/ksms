import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import type { TenantContext } from '../../common/auth/auth.types';
import { AppException } from '../../common/errors/app.exception';
import { startOfIndiaDay, todayInIndia } from '../../common/utils/dates';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { renderTablePdf } from './domain/table-pdf';

const branchOf = (t: TenantContext) => {
  if (!t.branchId) throw new AppException('BRANCH_REQUIRED', 'x-branch-id header is required', 400);
  return t.branchId;
};
const REGISTER_TITLES: Record<string, string> = {
  RX: 'Prescription Register (Schedule C / H / H1 / X)',
  H1: 'Schedule H1 Register',
  X: 'Schedule X Register',
};
const iso = (d: Date | string | null) =>
  d ? (typeof d === 'string' ? d : d.toISOString()).slice(0, 10) : '';

/** Registers (Rule 65) and the stock and tax reports of a pharmacy. Everything is computed on the server. */
@Injectable()
export class PharmacyReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private range(from?: string, to?: string) {
    const today = todayInIndia();
    const start = from ?? `${today.slice(0, 8)}01`;
    const end = to ?? today;
    if (start > end) throw new AppException('RANGE_INVALID', 'from must not be after to', 400);
    return { from: start, to: end };
  }

  // ---------- registers ----------

  async register(t: TenantContext, register: string, from?: string, to?: string, limit = 2000) {
    if (!REGISTER_TITLES[register]) throw new AppException('NOT_FOUND', 'Unknown register', 404);
    const r = this.range(from, to);
    const rows = await this.prisma.pharmacyRegisterEntry.findMany({
      where: {
        organizationId: t.organizationId,
        branchId: branchOf(t),
        register,
        entryDate: { gte: new Date(`${r.from}T00:00:00Z`), lte: new Date(`${r.to}T00:00:00Z`) },
      },
      orderBy: { serial: 'asc' },
      take: limit,
    });
    return {
      register,
      title: REGISTER_TITLES[register],
      from: r.from,
      to: r.to,
      entries: rows.map((e) => ({
        serial: e.serial,
        kind: e.kind,
        date: iso(e.entryDate),
        billNumber: e.billNumber,
        productName: e.productName,
        genericName: e.genericName,
        batchNumber: e.batchNumber,
        expiry: iso(e.expiryDate) || null,
        manufacturer: e.manufacturer,
        quantity: e.quantity.toString(),
        prescriberName: e.prescriberName,
        patientName: e.patientName,
        patientAddress: e.patientAddress,
        supplierName: e.supplierName,
      })),
    };
  }

  async registerPdf(t: TenantContext, register: string, from?: string, to?: string) {
    const data = await this.register(t, register, from, to, 5000);
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: t.organizationId },
      select: { name: true },
    });
    const buffer = renderTablePdf({
      title: `${data.title}`,
      subtitle: `${org.name}   |   ${data.from} to ${data.to}`,
      columns: [
        { title: 'Sl', width: 30, align: 'right' },
        { title: 'Date', width: 56 },
        { title: 'Bill', width: 64 },
        { title: 'Medicine', width: 130 },
        { title: 'Batch', width: 56 },
        { title: 'Exp', width: 40 },
        { title: 'Qty', width: 36, align: 'right' },
        { title: 'Prescriber', width: 100 },
        { title: 'Patient', width: 100 },
        { title: 'Patient address', width: 150 },
        { title: 'Note', width: 50 },
      ],
      rows: data.entries.map((e) => [
        String(e.serial),
        e.date,
        e.billNumber ?? '',
        e.productName,
        e.batchNumber ?? '',
        e.expiry ? e.expiry.slice(0, 7) : '',
        new Decimal(e.quantity).toFixed(0),
        e.prescriberName ?? '',
        e.patientName ?? '',
        e.patientAddress ?? '',
        e.kind === 'REVERSAL' ? 'REVERSED' : '',
      ]),
      footer: `${data.entries.length} entries`,
    });
    return { filename: `${register}-register-${data.from}-${data.to}.pdf`, buffer };
  }

  // ---------- stock reports ----------

  /** months: 0 = expired stock (not for sale); N = batches that expire within N months. Valued at cost. */
  async expiry(t: TenantContext, months = 0) {
    const branchId = branchOf(t);
    const today = new Date(`${todayInIndia()}T00:00:00Z`);
    const limit = new Date(today);
    limit.setUTCMonth(limit.getUTCMonth() + months);
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        product_id: string;
        name: string;
        batch_number: string;
        expiry_date: Date;
        qty: string;
        cost: string;
        mrp: string | null;
        value: string;
        supplier: string | null;
        purchase_id: string | null;
      }[]
    >`
      SELECT b.id, b.product_id, p.name, b.batch_number, b.expiry_date,
             b.quantity_on_hand::text AS qty, b.unit_cost::text AS cost, b.mrp::text AS mrp,
             (b.quantity_on_hand * b.unit_cost)::text AS value,
             (SELECT s.name FROM purchase_items pi
                JOIN purchases pu ON pu.id = pi.purchase_id AND pu.status <> 'CANCELLED'
                JOIN suppliers s ON s.id = pu.supplier_id
               WHERE pi.product_id = b.product_id AND pi.batch_number = b.batch_number
                 AND pu.branch_id = b.branch_id
               ORDER BY pu.purchase_date DESC LIMIT 1) AS supplier,
             (SELECT pu.id::text FROM purchase_items pi
                JOIN purchases pu ON pu.id = pi.purchase_id AND pu.status <> 'CANCELLED'
                JOIN suppliers s ON s.id = pu.supplier_id
               WHERE pi.product_id = b.product_id AND pi.batch_number = b.batch_number
                 AND pu.branch_id = b.branch_id
               ORDER BY pu.purchase_date DESC LIMIT 1) AS purchase_id
      FROM inventory_batches b JOIN products p ON p.id = b.product_id
      WHERE b.organization_id = ${t.organizationId}::uuid AND b.branch_id = ${branchId}::uuid
        AND b.quantity_on_hand > 0 AND b.expiry_date IS NOT NULL
        AND (
          (${months}::int = 0 AND b.expiry_date < ${today}::date)
          OR (${months}::int > 0 AND b.expiry_date >= ${today}::date AND b.expiry_date <= ${limit}::date)
        )
      ORDER BY b.expiry_date ASC, p.name ASC
      LIMIT 2000`;
    const filtered = rows;
    const total = filtered.reduce((a, r) => a.plus(r.value), new Decimal(0));
    return {
      months,
      asOf: todayInIndia(),
      totalValue: total.toFixed(2),
      rows: filtered.map((r) => ({
        batchId: r.id,
        productId: r.product_id,
        name: r.name,
        batchNumber: r.batch_number,
        expiry: iso(r.expiry_date),
        quantityBase: r.qty,
        unitCost: r.cost,
        mrp: r.mrp,
        value: new Decimal(r.value).toFixed(2),
        supplier: r.supplier,
        purchaseId: r.purchase_id,
      })),
    };
  }

  async batchStock(t: TenantContext) {
    const rows = await this.prisma.inventoryBatch.findMany({
      where: {
        organizationId: t.organizationId,
        branchId: branchOf(t),
        quantityOnHand: { gt: 0 },
        product: { priceSource: 'BATCH_MRP' },
      },
      include: { product: { select: { name: true } } },
      orderBy: [{ product: { name: 'asc' } }, { expiryDate: 'asc' }],
      take: 3000,
    });
    return {
      rows: rows.map((b) => ({
        batchId: b.id,
        productId: b.productId,
        name: b.product.name,
        batchNumber: b.batchNumber,
        expiry: iso(b.expiryDate) || null,
        mrp: b.mrp?.toString() ?? null,
        quantityBase: b.quantityOnHand.toString(),
        unitCost: b.unitCost.toString(),
        value: new Decimal(b.quantityOnHand.toString()).times(b.unitCost.toString()).toFixed(2),
      })),
    };
  }

  async purchaseRegister(t: TenantContext, from?: string, to?: string) {
    const r = this.range(from, to);
    const rows = await this.prisma.$queryRaw<
      {
        purchase_date: Date;
        purchase_number: string;
        supplier_invoice_no: string | null;
        supplier: string;
        licence: string | null;
        product: string;
        manufacturer: string | null;
        batch_number: string | null;
        expiry_date: Date | null;
        qty: string;
        free_qty: string;
      }[]
    >`
      SELECT pu.purchase_date, pu.purchase_number, pu.supplier_invoice_no, s.name AS supplier,
             s.drug_licence_number AS licence, p.name AS product, dd.manufacturer,
             pi.batch_number, pi.expiry_date, pi.quantity::text AS qty, pi.free_quantity::text AS free_qty
      FROM purchase_items pi
      JOIN purchases pu ON pu.id = pi.purchase_id
      JOIN suppliers s ON s.id = pu.supplier_id
      JOIN products p ON p.id = pi.product_id
      LEFT JOIN product_drug_details dd ON dd.product_id = p.id
      WHERE pu.organization_id = ${t.organizationId}::uuid AND pu.branch_id = ${branchOf(t)}::uuid
        AND pu.status <> 'CANCELLED' AND pu.status <> 'DRAFT'
        AND pu.purchase_date BETWEEN ${r.from}::date AND ${r.to}::date
      ORDER BY pu.purchase_date, pu.purchase_number
      LIMIT 3000`;
    return {
      from: r.from,
      to: r.to,
      rows: rows.map((x) => ({
        date: iso(x.purchase_date),
        purchaseNumber: x.purchase_number,
        supplierBillNo: x.supplier_invoice_no,
        supplier: x.supplier,
        supplierLicence: x.licence,
        product: x.product,
        manufacturer: x.manufacturer,
        batchNumber: x.batch_number,
        expiry: iso(x.expiry_date) || null,
        quantity: x.qty,
        freeQuantity: x.free_qty,
      })),
    };
  }

  /**
   * Everything the Insights screen draws, in one call: daily sales, top medicines, how customers paid, Rx versus
   * OTC, and what the stock is worth by expiry band. Cancelled bills are left out. Computed on the server.
   */
  async insights(t: TenantContext, days = 7) {
    const branchId = branchOf(t);
    const org = t.organizationId;
    const today = todayInIndia();
    const start = new Date(`${today}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() - (days - 1));
    const from = start.toISOString().slice(0, 10);
    const prevStart = new Date(start);
    prevStart.setUTCDate(prevStart.getUTCDate() - days);
    const prevFrom = prevStart.toISOString().slice(0, 10);

    // the day a bill was SOLD (an offline bill can reach the server later), in India time
    const day = Prisma.sql`(s.sold_at AT TIME ZONE 'Asia/Kolkata')::date`;
    // plain time ranges on sold_at, so the (organization, branch, sold_at) index is used
    const tomorrow = new Date(`${today}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const fromTs = startOfIndiaDay(from);
    const prevTs = startOfIndiaDay(prevFrom);
    const endTs = startOfIndiaDay(tomorrow.toISOString().slice(0, 10));
    const inPeriod = Prisma.sql`s.sold_at >= ${fromTs} AND s.sold_at < ${endTs}`;
    const [daily, prev, top, pay, sched, bands] = await Promise.all([
      this.prisma.$queryRaw<{ d: Date; total: string; bills: bigint }[]>`
        SELECT ${day} AS d, sum(s.total)::text AS total, count(*)::bigint AS bills
        FROM sales s WHERE s.organization_id = ${org}::uuid AND s.branch_id = ${branchId}::uuid
          AND s.status = 'COMPLETED' AND ${inPeriod}
        GROUP BY 1 ORDER BY 1`,
      this.prisma.$queryRaw<{ total: string | null }[]>`
        SELECT sum(s.total)::text AS total FROM sales s
        WHERE s.organization_id = ${org}::uuid AND s.branch_id = ${branchId}::uuid AND s.status = 'COMPLETED'
          AND s.sold_at >= ${prevTs} AND s.sold_at < ${fromTs}`,
      this.prisma.$queryRaw<{ name: string; revenue: string; units: string }[]>`
        SELECT si.product_name_snapshot AS name, sum(si.line_total)::text AS revenue, sum(si.base_quantity)::text AS units
        FROM sale_items si JOIN sales s ON s.id = si.sale_id
        WHERE s.organization_id = ${org}::uuid AND s.branch_id = ${branchId}::uuid AND s.status = 'COMPLETED'
          AND ${inPeriod}
        GROUP BY si.product_name_snapshot ORDER BY sum(si.line_total) DESC LIMIT 6`,
      this.prisma.$queryRaw<{ method: string; amount: string }[]>`
        SELECT p.method::text AS method, sum(sp.amount)::text AS amount
        FROM sale_payments sp JOIN payments p ON p.id = sp.payment_id JOIN sales s ON s.id = sp.sale_id
        WHERE s.organization_id = ${org}::uuid AND s.branch_id = ${branchId}::uuid AND s.status = 'COMPLETED'
          AND ${inPeriod}
        GROUP BY 1 ORDER BY 2 DESC`,
      this.prisma.$queryRaw<{ schedule: string; amount: string }[]>`
        SELECT COALESCE(si.schedule_snapshot, 'NONE') AS schedule, sum(si.line_total)::text AS amount
        FROM sale_items si JOIN sales s ON s.id = si.sale_id
        WHERE s.organization_id = ${org}::uuid AND s.branch_id = ${branchId}::uuid AND s.status = 'COMPLETED'
          AND ${inPeriod}
        GROUP BY 1 ORDER BY 2 DESC`,
      this.prisma.$queryRaw<{ band: string; value: string; batches: bigint }[]>`
        SELECT CASE
                 WHEN b.expiry_date IS NULL THEN 'none'
                 WHEN b.expiry_date < ${today}::date THEN 'expired'
                 WHEN b.expiry_date <= (${today}::date + interval '1 month') THEN 'm1'
                 WHEN b.expiry_date <= (${today}::date + interval '3 months') THEN 'm3'
                 WHEN b.expiry_date <= (${today}::date + interval '6 months') THEN 'm6'
                 ELSE 'later' END AS band,
               sum(b.quantity_on_hand * b.unit_cost)::text AS value, count(*)::bigint AS batches
        FROM inventory_batches b JOIN products p ON p.id = b.product_id
        WHERE b.organization_id = ${org}::uuid AND b.branch_id = ${branchId}::uuid
          AND b.quantity_on_hand > 0 AND p.price_source = 'BATCH_MRP'
        GROUP BY 1`,
    ]);

    // one point per day, zero for quiet days, so the chart never skips a date
    const byDay = new Map(daily.map((r) => [iso(r.d), r]));
    const series = Array.from({ length: days }, (_, i) => {
      const d = new Date(start);
      d.setUTCDate(d.getUTCDate() + i);
      const key = d.toISOString().slice(0, 10);
      const r = byDay.get(key);
      return {
        date: key,
        total: new Decimal(r?.total ?? 0).toFixed(2),
        bills: Number(r?.bills ?? 0),
      };
    });
    const revenue = series.reduce((a, p) => a.plus(p.total), new Decimal(0));
    const bills = series.reduce((a, p) => a + p.bills, 0);
    const before = new Decimal(prev[0]?.total ?? 0);
    const order = ['expired', 'm1', 'm3', 'm6', 'later', 'none'];
    const bandMap = new Map(bands.map((b) => [b.band, b]));
    return {
      days,
      from,
      to: today,
      revenue: revenue.toFixed(2),
      bills,
      averageBill: bills ? revenue.div(bills).toFixed(2) : '0.00',
      previousRevenue: before.toFixed(2),
      changePercent: before.gt(0) ? revenue.minus(before).div(before).times(100).toFixed(1) : null,
      series,
      topMedicines: top.map((r) => ({
        name: r.name,
        revenue: new Decimal(r.revenue).toFixed(2),
        units: new Decimal(r.units).toFixed(0),
      })),
      payments: pay.map((r) => ({ method: r.method, amount: new Decimal(r.amount).toFixed(2) })),
      schedules: sched.map((r) => ({
        schedule: r.schedule,
        amount: new Decimal(r.amount).toFixed(2),
      })),
      expiryBands: order.map((band) => ({
        band,
        value: new Decimal(bandMap.get(band)?.value ?? 0).toFixed(2),
        batches: Number(bandMap.get(band)?.batches ?? 0),
      })),
    };
  }

  /** Sales split by GST rate and HSN: taxable value, CGST, SGST, IGST. Cancelled bills are left out. */
  async gstByRate(t: TenantContext, from?: string, to?: string) {
    const r = this.range(from, to);
    const rows = await this.prisma.$queryRaw<
      {
        rate: string;
        hsn: string | null;
        taxable: string;
        cgst: string;
        sgst: string;
        igst: string;
        total: string;
        returned: string;
      }[]
    >`
      SELECT si.tax_rate_percent::text AS rate, si.hsn_snapshot AS hsn,
             sum(si.taxable_value)::text AS taxable, sum(si.cgst_amount)::text AS cgst,
             sum(si.sgst_amount)::text AS sgst, sum(si.igst_amount)::text AS igst,
             sum(si.line_total)::text AS total, sum(si.returned_amount)::text AS returned
      FROM sale_items si JOIN sales s ON s.id = si.sale_id
      WHERE s.organization_id = ${t.organizationId}::uuid AND s.branch_id = ${branchOf(t)}::uuid
        AND s.status = 'COMPLETED'
        AND (s.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN ${r.from}::date AND ${r.to}::date
      GROUP BY si.tax_rate_percent, si.hsn_snapshot
      ORDER BY si.tax_rate_percent, si.hsn_snapshot`;
    const sum = (k: 'taxable' | 'cgst' | 'sgst' | 'igst' | 'total') =>
      rows.reduce((a, x) => a.plus(x[k]), new Decimal(0)).toFixed(2);
    return {
      from: r.from,
      to: r.to,
      rows: rows.map((x) => ({
        ratePercent: new Decimal(x.rate).toFixed(2),
        hsn: x.hsn,
        taxable: new Decimal(x.taxable).toFixed(2),
        cgst: new Decimal(x.cgst).toFixed(2),
        sgst: new Decimal(x.sgst).toFixed(2),
        igst: new Decimal(x.igst).toFixed(2),
        total: new Decimal(x.total).toFixed(2),
        returned: new Decimal(x.returned).toFixed(2),
      })),
      totals: {
        taxable: sum('taxable'),
        cgst: sum('cgst'),
        sgst: sum('sgst'),
        igst: sum('igst'),
        total: sum('total'),
      },
    };
  }
}
