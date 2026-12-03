import Decimal from 'decimal.js';

/** Schedules that need a prescription on the bill (Drugs Rules 1945). */
export const PRESCRIPTION_SCHEDULES = ['C', 'H', 'H1', 'X'] as const;
export const SCHEDULES = ['NONE', 'G', ...PRESCRIPTION_SCHEDULES] as const;
export type Schedule = (typeof SCHEDULES)[number];

export const needsPrescription = (s: string | null | undefined): boolean =>
  !!s && (PRESCRIPTION_SCHEDULES as readonly string[]).includes(s);

/** The register a supply of this schedule is written to (besides the prescription register RX). */
export const specialRegisterFor = (s: string | null | undefined): 'H1' | 'X' | null =>
  s === 'H1' ? 'H1' : s === 'X' ? 'X' : null;

/** MRP of one BASE unit (one tablet) from the MRP of a pack of `mrpFactor` base units. */
export function mrpPerBaseUnit(mrp: Decimal.Value, mrpFactor: Decimal.Value): Decimal {
  const f = new Decimal(mrpFactor);
  if (f.lte(0)) throw new Error('mrpFactor must be positive');
  return new Decimal(mrp).div(f);
}

/**
 * Price for `baseQuantity` units from a batch MRP: pro-rata, rounded DOWN to the paisa (DPCO 2013: a loose
 * quantity is never charged above its share of the MRP), then reduced by the product's default discount.
 * The discounted figure is also rounded down, so the customer is never charged above MRP.
 */
export function proRataPrice(
  mrpPerBase: Decimal.Value,
  baseQuantity: Decimal.Value,
  discountPercent?: Decimal.Value | null,
): { atMrp: Decimal; price: Decimal } {
  const atMrp = new Decimal(mrpPerBase).times(baseQuantity).toDecimalPlaces(2, Decimal.ROUND_DOWN);
  const d = new Decimal(discountPercent ?? 0);
  const price = d.gt(0)
    ? atMrp.times(new Decimal(100).minus(d)).div(100).toDecimalPlaces(2, Decimal.ROUND_DOWN)
    : atMrp;
  return { atMrp, price };
}

/** "07/2027" or "2027-07" or "2027-07-15" -> last day of that month as YYYY-MM-DD, or null if not valid. */
export function expiryFromMonth(input: string): string | null {
  const t = input.trim();
  let y: number;
  let m: number;
  let mm = /^(\d{1,2})\/(\d{4})$/.exec(t);
  if (mm) {
    m = Number(mm[1]);
    y = Number(mm[2]);
  } else if ((mm = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(t))) {
    y = Number(mm[1]);
    m = Number(mm[2]);
  } else return null;
  if (m < 1 || m > 12) return null;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
}
