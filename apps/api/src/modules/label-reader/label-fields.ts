import Decimal from 'decimal.js';

/** What a label photo told us. Every field may be missing; the app shows them for the user to check. */
export interface LabelFields {
  batch: string | null;
  /** "MM/YYYY" */
  expiry: string | null;
  /** "MM/YYYY" */
  made: string | null;
  /** Decimal string with 2 places, e.g. "119.00". */
  mrp: string | null;
  /** Tablets / capsules the MRP is for, e.g. "10". */
  packSize: string | null;
}

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** "6t 00126" -> "6T00126". A batch has at least one digit and only letters, digits, / . - */
export function cleanBatch(v: unknown): string | null {
  const s = text(v)?.replace(/\s+/g, '').toUpperCase() ?? null;
  return s && /^[A-Z0-9][A-Z0-9/.-]{1,19}$/.test(s) && /\d/.test(s) ? s : null;
}

/** "3/2028", "03/2028", "03-2028" -> "03/2028"; anything else -> null. */
export function cleanMonth(v: unknown): string | null {
  const m = /^(\d{1,2})\s*[/.-]\s*(20\d\d)$/.exec(text(v) ?? '');
  if (!m) return null;
  const month = Number(m[1]);
  const year = Number(m[2]);
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;
  return `${String(month).padStart(2, '0')}/${year}`;
}

/** "₹ 1,119.5" -> "1119.50". Money stays a decimal string; never a JS number. */
export function cleanMoney(v: unknown): string | null {
  const s = text(v)
    ?.replace(/^(?:rs\.?|inr|₹)\s*/i, '')
    .replace(/,/g, '');
  if (!s || !/^\d{1,6}(?:\.\d{1,2})?$/.test(s)) return null;
  const d = new Decimal(s);
  return d.gt(0) ? d.toFixed(2) : null;
}

export function cleanPackSize(v: unknown): string | null {
  const s = typeof v === 'number' ? String(v) : text(v);
  return s && /^[1-9]\d{0,2}$/.test(s) ? s : null;
}

/** Turns the model's answer into checked fields; anything malformed becomes null. */
export function cleanFields(raw: unknown): LabelFields {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    batch: cleanBatch(r.batch),
    expiry: cleanMonth(r.expiry),
    made: cleanMonth(r.made),
    mrp: cleanMoney(r.mrp),
    packSize: cleanPackSize(r.packSize),
  };
}
