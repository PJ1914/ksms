import Decimal from 'decimal.js';

/**
 * How the day is going, for the picture on Home. It compares today so far with the same time yesterday (so a
 * morning is never judged against a whole day) and with the best full day of the last 30.
 *
 *  - open:   nothing sold yet today
 *  - record: today so far already beats the best full day in the last 30 (needs a week of history first)
 *  - good:   at least 15% ahead of the same time yesterday
 *  - quiet:  at least 15% behind it
 *  - steady: anything in between, or no baseline to compare with
 */
export type HomeMood = 'open' | 'quiet' | 'steady' | 'good' | 'record';

/** The change that counts as "better" or "worse", in percent. */
export const MOOD_THRESHOLD_PERCENT = 15;
/** Days of history needed before a "record day" means something. */
export const RECORD_MIN_HISTORY_DAYS = 7;

export interface MoodInput {
  /** Bills made today so far. */
  todayBills: number;
  /** Today so far and yesterday up to the same time, in the same measure (rupees, or bill counts). */
  today: Decimal.Value;
  yesterdaySameTime: Decimal.Value;
  /** The best full day in the last 30 days (not today), and how many of those days had any sales. */
  bestDay: Decimal.Value;
  historyDays: number;
}

export function homeMood(i: MoodInput): { mood: HomeMood; changePercent: number | null } {
  if (i.todayBills <= 0) return { mood: 'open', changePercent: null };
  const today = new Decimal(i.today);
  const before = new Decimal(i.yesterdaySameTime);
  const changePercent = before.gt(0)
    ? today
        .minus(before)
        .div(before)
        .times(100)
        .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
        .toNumber()
    : null;
  if (i.historyDays >= RECORD_MIN_HISTORY_DAYS && today.gt(0) && today.gt(new Decimal(i.bestDay))) {
    return { mood: 'record', changePercent };
  }
  if (changePercent === null) return { mood: 'steady', changePercent };
  if (changePercent >= MOOD_THRESHOLD_PERCENT) return { mood: 'good', changePercent };
  if (changePercent <= -MOOD_THRESHOLD_PERCENT) return { mood: 'quiet', changePercent };
  return { mood: 'steady', changePercent };
}

/** How a bill was paid, in one word for a list row. */
export type PaidHow =
  'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'OTHER' | 'KHATA' | 'PART' | 'SPLIT';

/**
 * Nothing paid and some on account → KHATA; part paid and part on account → PART; otherwise the payment mode,
 * or SPLIT when more than one mode was used.
 */
export function paidHow(
  paid: Decimal.Value,
  credit: Decimal.Value,
  methods: readonly string[],
): PaidHow {
  const owes = new Decimal(credit).gt(0);
  if (owes && new Decimal(paid).lte(0)) return 'KHATA';
  if (owes) return 'PART';
  const modes = [...new Set(methods)];
  if (modes.length > 1) return 'SPLIT';
  return (modes[0] as PaidHow | undefined) ?? 'CASH';
}
