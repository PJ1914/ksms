import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import type { TenantContext } from '../../common/auth/auth.types';
import type { RolePermissions } from '../../common/auth/role-permission.service';
import { startOfIndiaDay, todayInIndia } from '../../common/utils/dates';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { addDays, money } from './domain/report-math';
import { homeMood, paidHow, type HomeMood, type PaidHow } from './domain/home-mood';
import { SalesReportsService, branchOf } from './sales-reports.service';

const may = (p: RolePermissions, key: string) => p.isOwner || p.keys.has(key);
const HISTORY_DAYS = 30;
const RECENT_BILLS = 5;
const PICTURES_PER_BILL = 3;
const DAY_MS = 86_400_000;

export interface RecentBill {
  id: string;
  saleNumber: string;
  soldAt: string;
  /** null for a walk-in customer. */
  customerName: string | null;
  total: string;
  paidHow: PaidHow;
  /** How many lines the bill has. */
  itemCount: number;
  /** The first few lines, for the pictures (the phone picks a picture from the category and name). */
  items: { name: string; category: string | null }[];
}

/**
 * What the phone's Home adds to the dashboard: how the day is going, the last week, recent bills and the buying
 * prices still missing. Read-only and scoped to the caller's shop and branch. Money figures are left out (null)
 * when the role may not see sales; the mood then goes by the number of bills instead of rupees.
 */
@Injectable()
export class HomeInsightsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sales: SalesReportsService,
  ) {}

  async get(t: TenantContext, perms: RolePermissions, now: Date = new Date()) {
    const branchId = branchOf(t);
    const today = todayInIndia(now);
    const seesMoney = may(perms, 'report.sales');
    const seesCosts = may(perms, 'stock.adjust') && may(perms, 'report.inventory');

    const [pace, week, recentBills, missingCosts] = await Promise.all([
      this.pace(t, branchId, today, now),
      seesMoney ? this.week(t, today) : null,
      this.recentBills(t, branchId),
      seesCosts ? this.missingCosts(t, branchId) : null,
    ]);

    // Rupees when the role may see sales, bill counts when it may not.
    const measure = seesMoney
      ? {
          today: pace.todayNet,
          yesterday: pace.yesterdayNet,
          best: pace.bestDayNet,
        }
      : { today: pace.todayBills, yesterday: pace.yesterdayBills, best: pace.bestDayBills };
    const { mood, changePercent } = homeMood({
      todayBills: pace.todayBills,
      today: measure.today,
      yesterdaySameTime: measure.yesterday,
      bestDay: measure.best,
      historyDays: pace.historyDays,
    });

    return {
      date: today,
      mood: mood as HomeMood,
      /** What the mood and the percentage are measured in. */
      basis: seesMoney ? ('sales' as const) : ('bills' as const),
      /** Today so far against yesterday at the same time; null when yesterday had nothing by then. */
      changePercent,
      /** The last 7 days (oldest first, today last), 0 for a day with no sales. Null without report.sales. */
      week,
      /** Products with no buying price, the same ones the Fix buying prices list shows. Null without the rights. */
      missingCosts,
      recentBills,
    };
  }

  /**
   * Today so far, yesterday up to the same clock time, and the best full day of the last 30 days, all from the
   * bills table with the same rule (completed bills, price before GST), so they can be compared fairly.
   */
  private async pace(t: TenantContext, branchId: string, today: string, now: Date) {
    const startToday = startOfIndiaDay(today);
    const startYesterday = startOfIndiaDay(addDays(today, -1));
    // India has no daylight saving: the same clock time yesterday is exactly 24 hours ago
    const sameTimeYesterday = new Date(now.getTime() - DAY_MS);
    const since = startOfIndiaDay(addDays(today, -HISTORY_DAYS));
    const ts = (d: Date) => Prisma.sql`${d.toISOString()}::timestamptz`;

    const [row, best] = await Promise.all([
      this.prisma.$queryRaw<
        { today_bills: number; today_net: string; y_bills: number; y_net: string }[]
      >`
        SELECT count(*) FILTER (WHERE s.sold_at >= ${ts(startToday)})::int AS today_bills,
               COALESCE(sum(s.taxable_total) FILTER (WHERE s.sold_at >= ${ts(startToday)}), 0)::text AS today_net,
               count(*) FILTER (WHERE s.sold_at >= ${ts(startYesterday)} AND s.sold_at < ${ts(sameTimeYesterday)})::int AS y_bills,
               COALESCE(sum(s.taxable_total) FILTER (WHERE s.sold_at >= ${ts(startYesterday)} AND s.sold_at < ${ts(sameTimeYesterday)}), 0)::text AS y_net
        FROM sales s
        WHERE s.organization_id = ${t.organizationId}::uuid AND s.branch_id = ${branchId}::uuid
          AND s.status = 'COMPLETED' AND s.sold_at >= ${ts(startYesterday)}`,
      // the best whole day before today, and how many of those days had any bills
      this.prisma.$queryRaw<{ days: number; best_net: string; best_bills: number }[]>`
        SELECT count(*)::int AS days, COALESCE(max(net), 0)::text AS best_net, COALESCE(max(bills), 0)::int AS best_bills
        FROM (
          SELECT (s.sold_at AT TIME ZONE 'Asia/Kolkata')::date AS day,
                 sum(s.taxable_total) AS net, count(*) AS bills
          FROM sales s
          WHERE s.organization_id = ${t.organizationId}::uuid AND s.branch_id = ${branchId}::uuid
            AND s.status = 'COMPLETED' AND s.sold_at >= ${ts(since)} AND s.sold_at < ${ts(startToday)}
          GROUP BY 1
        ) d`,
    ]);
    const r = row[0]!;
    const b = best[0]!;
    return {
      todayBills: r.today_bills,
      todayNet: new Decimal(r.today_net),
      yesterdayBills: r.y_bills,
      yesterdayNet: new Decimal(r.y_net),
      bestDayNet: new Decimal(b.best_net),
      bestDayBills: b.best_bills,
      historyDays: b.days,
    };
  }

  /** Net sales for each of the last 7 days from the sales report, so the bars match the figure on the hero. */
  private async week(t: TenantContext, today: string) {
    const from = addDays(today, -6);
    const report = await this.sales.summary(t, { from, to: today, groupBy: 'day' });
    const byDay = new Map(report.series.map((d) => [d.date!, d.netSales]));
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(from, i);
      return { date, netSales: byDay.get(date) ?? money(0) };
    });
  }

  /** The same products the Fix buying prices list shows (cost 0 or never set). */
  private async missingCosts(t: TenantContext, branchId: string): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n
      FROM products p
      LEFT JOIN inventory_balances b ON b.product_id = p.id AND b.branch_id = ${branchId}::uuid
      WHERE p.organization_id = ${t.organizationId}::uuid AND p.deleted_at IS NULL
        AND p.kind = 'STOCK' AND COALESCE(b.average_cost, 0) = 0`;
    return rows[0]?.n ?? 0;
  }

  /** The latest completed bills of this branch with what was on them, for the pictures. */
  private async recentBills(t: TenantContext, branchId: string): Promise<RecentBill[]> {
    const bills = await this.prisma.$queryRaw<
      {
        id: string;
        sale_number: string;
        sold_at: Date;
        customer: string | null;
        total: string;
        paid: string;
        credit: string;
        methods: string[] | null;
        item_count: number;
      }[]
    >`
      SELECT s.id, s.sale_number, s.sold_at, c.name AS customer,
             s.total::text AS total, s.paid_total::text AS paid, s.credit_amount::text AS credit,
             (SELECT array_agg(p.method::text) FROM sale_payments sp JOIN payments p ON p.id = sp.payment_id
               WHERE sp.sale_id = s.id) AS methods,
             (SELECT count(*)::int FROM sale_items i WHERE i.sale_id = s.id) AS item_count
      FROM sales s LEFT JOIN customers c ON c.id = s.customer_id
      WHERE s.organization_id = ${t.organizationId}::uuid AND s.branch_id = ${branchId}::uuid
        AND s.status = 'COMPLETED'
      ORDER BY s.sold_at DESC, s.id DESC
      LIMIT ${RECENT_BILLS}`;
    if (bills.length === 0) return [];

    const lines = await this.prisma.$queryRaw<
      { sale_id: string; name: string; category: string | null }[]
    >`
      SELECT i.sale_id, i.product_name_snapshot AS name, pc.name AS category
      FROM sale_items i
      JOIN products p ON p.id = i.product_id
      LEFT JOIN product_categories pc ON pc.id = p.category_id
      WHERE i.organization_id = ${t.organizationId}::uuid
        AND i.sale_id IN (${Prisma.join(bills.map((b) => Prisma.sql`${b.id}::uuid`))})
      ORDER BY i.sale_id, i.id`;
    const byBill = new Map<string, { name: string; category: string | null }[]>();
    for (const l of lines) {
      const list = byBill.get(l.sale_id) ?? [];
      if (list.length < PICTURES_PER_BILL) list.push({ name: l.name, category: l.category });
      byBill.set(l.sale_id, list);
    }

    return bills.map((b) => ({
      id: b.id,
      saleNumber: b.sale_number,
      soldAt: b.sold_at.toISOString(),
      customerName: b.customer,
      total: money(b.total),
      paidHow: paidHow(b.paid, b.credit, b.methods ?? []),
      itemCount: b.item_count,
      items: byBill.get(b.id) ?? [],
    }));
  }
}
