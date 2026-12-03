import Decimal from 'decimal.js';

export interface UnitInfo {
  code: string;
  factorToBase: string;
}

/** "3 STRIP + 4 TAB" for a quantity held in base units, using the biggest pack unit of the product. */
export function stockText(baseQty: string, baseCode: string, units: UnitInfo[]): string {
  const q = new Decimal(baseQty);
  if (q.lte(0)) return `0 ${baseCode}`;
  const pack = units
    .filter((u) => u.code !== baseCode && new Decimal(u.factorToBase).gt(1))
    .sort((a, b) => new Decimal(b.factorToBase).comparedTo(a.factorToBase))[0];
  if (!pack) return `${q.toDecimalPlaces(3).toFixed()} ${baseCode}`;
  const f = new Decimal(pack.factorToBase);
  const packs = q.div(f).floor();
  const loose = q.minus(packs.times(f));
  if (packs.isZero()) return `${loose.toDecimalPlaces(3).toFixed()} ${baseCode}`;
  return loose.isZero()
    ? `${packs.toFixed()} ${pack.code}`
    : `${packs.toFixed()} ${pack.code} + ${loose.toDecimalPlaces(3).toFixed()} ${baseCode}`;
}

/** Typed "7/27", "07/2027" or "2027-07" into the last day of that month, or null when it is not a month. */
export function expiryFromTyped(input: string): string | null {
  const t = input.trim();
  let m: number;
  let y: number;
  let r = /^(\d{1,2})\s*[/-]\s*(\d{2}|\d{4})$/.exec(t);
  if (r) {
    m = Number(r[1]);
    y = r[2]!.length === 2 ? 2000 + Number(r[2]) : Number(r[2]);
  } else if ((r = /^(\d{4})-(\d{2})$/.exec(t))) {
    y = Number(r[1]);
    m = Number(r[2]);
  } else return null;
  if (m < 1 || m > 12 || y < 2000 || y > 2100) return null;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
}
