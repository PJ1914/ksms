import Decimal from 'decimal.js';
import type { HomeMood, PaidHow } from '@/api/types';

/**
 * The words and shapes behind the Home screen, as plain functions so they can be tested: the line under the
 * sales figure, the 7-day bars, how a bill was paid, and which "needs attention" rows to show.
 */

export const MOOD_TEXT: Record<HomeMood, { title: string; sub: string }> = {
  open: { title: 'Ready to open?', sub: 'Make your first bill of the day' },
  quiet: { title: 'A quiet morning', sub: 'Yesterday was busier by now' },
  steady: { title: 'Steady day', sub: 'About the same as yesterday' },
  good: { title: 'A good day', sub: 'Ahead of yesterday' },
  record: { title: 'Best day this month!', sub: 'Your highest in the last 30 days' },
};

/** "↑ 12% vs same time yesterday"; nothing when there is nothing to compare with. */
export function changeChip(mood: HomeMood, percent: number | null): string | null {
  if (mood === 'open') return 'No bills yet';
  if (percent === null) return null;
  if (percent === 0) return 'Same as yesterday';
  return `${percent > 0 ? '↑' : '↓'} ${Math.abs(percent)}% vs same time yesterday`;
}

export interface Bar {
  date: string;
  /** "Mon", or "Today" for the last day. */
  label: string;
  /** Bar height in px, from 4 (no sales) up to `maxHeight`. */
  height: number;
  today: boolean;
  amount: string;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Bars for the last 7 days: the best day is full height, a day with no sales is a thin stub. */
export function weekBars(
  week: { date: string; netSales: string }[],
  maxHeight = 84,
): { bars: Bar[]; total: string } {
  const amounts = week.map((d) => new Decimal(d.netSales));
  const max = amounts.reduce((m, a) => Decimal.max(m, a), new Decimal(0));
  const total = amounts.reduce((s, a) => s.plus(a), new Decimal(0));
  const bars = week.map((d, i) => {
    const last = i === week.length - 1;
    const a = amounts[i]!;
    return {
      date: d.date,
      label: last
        ? 'Today'
        : (WEEKDAYS[new Date(`${d.date}T00:00:00Z`).getUTCDay()] ?? d.date.slice(8)),
      height:
        max.gt(0) && a.gt(0) ? Math.max(6, Math.round(a.div(max).times(maxHeight).toNumber())) : 4,
      today: last,
      amount: d.netSales,
    };
  });
  return { bars, total: total.toFixed(2) };
}

export const PAID_TEXT: Record<PaidHow, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  CARD: 'Card',
  BANK_TRANSFER: 'Bank',
  OTHER: 'Other',
  KHATA: 'On khata',
  PART: 'Part on khata',
  SPLIT: 'Split',
};

/** Colours for the small tag on a bill: money owed stands out, paid modes are calm. */
export function paidTone(how: PaidHow): 'khata' | 'upi' | 'cash' {
  return how === 'KHATA' || how === 'PART' ? 'khata' : how === 'CASH' ? 'cash' : 'upi';
}

/** "10:42 am" for a bill made today, "3 Dec" for an earlier day (India time). */
export function billWhen(soldAtIso: string, today: string): string {
  const d = new Date(soldAtIso);
  if (Number.isNaN(d.getTime())) return '';
  const ist = new Date(d.getTime() + 5.5 * 3_600_000);
  const day = ist.toISOString().slice(0, 10);
  if (day === today) {
    let h = ist.getUTCHours();
    const min = String(ist.getUTCMinutes()).padStart(2, '0');
    const ampm = h >= 12 ? 'pm' : 'am';
    h = h % 12 || 12;
    return `${h}:${min} ${ampm}`;
  }
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return `${Number(day.slice(8))} ${months[Number(day.slice(5, 7)) - 1]}`;
}

export interface AttentionRow {
  key: 'costs' | 'low' | 'expiring';
  text: string;
  sub?: string;
  /** The row that most needs doing is shown in red. */
  urgent?: boolean;
}

const items = (n: number) => `${n} item${n === 1 ? '' : 's'}`;

/**
 * The "needs attention" rows: only those with something to do. `null` means the role may not see that figure.
 * `allGood` is true only when at least one figure is known and every known one is zero.
 */
export function attentionRows(c: {
  missingCosts: number | null;
  lowStock: number | null;
  expiring: number | null;
}): { rows: AttentionRow[]; allGood: boolean; known: boolean } {
  const rows: AttentionRow[] = [];
  if (c.missingCosts) {
    rows.push({
      key: 'costs',
      text: `${c.missingCosts} product${c.missingCosts === 1 ? ' has' : 's have'} no buying price`,
      sub: 'Profit is wrong until they are filled',
      urgent: true,
    });
  }
  if (c.lowStock) rows.push({ key: 'low', text: `${items(c.lowStock)} low on stock` });
  if (c.expiring) {
    rows.push({
      key: 'expiring',
      text: `${items(c.expiring)} ${c.expiring === 1 ? 'expires' : 'expire'} within 30 days`,
    });
  }
  const known = [c.missingCosts, c.lowStock, c.expiring].some((v) => v !== null);
  return { rows, allGood: known && rows.length === 0, known };
}
