import Decimal from 'decimal.js';

/** One day of stock movement of one product (all quantities positive, in the base unit). */
export interface DayMovement {
  date: string;
  received: Decimal;
  returned: Decimal;
  sold: Decimal;
  other: Decimal;
  suppliers: string | null;
}

export interface FormNDay {
  date: string;
  opening: Decimal;
  received: Decimal;
  returned: Decimal;
  sold: Decimal;
  other: Decimal;
  closing: Decimal;
  suppliers: string | null;
}

const addDay = (d: string) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * Walks every day from `from` to `to` (inclusive): the opening of a day is the closing of the day before, and
 * closing = opening + received + returned - sold - other. A day with no movement keeps the same stock.
 * `opening` is the stock before the first day. Pure and exact (decimal arithmetic), so the register always adds up.
 */
export function rollForward(
  from: string,
  to: string,
  opening: Decimal,
  movements: readonly DayMovement[],
): FormNDay[] {
  const byDate = new Map(movements.map((m) => [m.date, m]));
  const zero = new Decimal(0);
  const out: FormNDay[] = [];
  let carry = opening;
  for (let d = from; d <= to; d = addDay(d)) {
    const m = byDate.get(d);
    const received = m?.received ?? zero;
    const returned = m?.returned ?? zero;
    const sold = m?.sold ?? zero;
    const other = m?.other ?? zero;
    const closing = carry.plus(received).plus(returned).minus(sold).minus(other);
    out.push({
      date: d,
      opening: carry,
      received,
      returned,
      sold,
      other,
      closing,
      suppliers: m?.suppliers ?? null,
    });
    carry = closing;
  }
  return out;
}
