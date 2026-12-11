import { AGRI_KINDS, type AgriKind } from '@ksms/constants';

/**
 * Pure rules of the agri shop (no database, no Nest): what a product kind needs, seasons and harvest due dates,
 * the PoS receipt number, and the reminder message. Unit tested.
 */

export interface KindRules {
  trackBatch: boolean;
  trackExpiry: boolean;
  /** Printed MRP per batch (the batch-MRP engine). False for tools, which are sold at the catalogue price. */
  batchMrp: boolean;
  hsnCode: string | null;
  gstRatePercent: string | null;
}

/**
 * Batch / expiry / price rules per kind (issue A2) with starting GST values. The GST values are defaults for a
 * product that has none yet; the shop's accountant confirms them in the pilot (see docs/architecture/AGRI.md).
 */
export const KIND_RULES: Record<AgriKind, KindRules> = {
  FERTILIZER: {
    trackBatch: true,
    trackExpiry: false,
    batchMrp: true,
    hsnCode: '3105',
    gstRatePercent: '5',
  },
  MICRONUTRIENT: {
    trackBatch: true,
    trackExpiry: true,
    batchMrp: true,
    hsnCode: '3105',
    gstRatePercent: '12',
  },
  BIO_FERTILIZER: {
    trackBatch: true,
    trackExpiry: true,
    batchMrp: true,
    hsnCode: '3101',
    gstRatePercent: '5',
  },
  PESTICIDE: {
    trackBatch: true,
    trackExpiry: true,
    batchMrp: true,
    hsnCode: '3808',
    gstRatePercent: '18',
  },
  BIO_PESTICIDE: {
    trackBatch: true,
    trackExpiry: true,
    batchMrp: true,
    hsnCode: '3808',
    gstRatePercent: '12',
  },
  SEED: {
    trackBatch: true,
    trackExpiry: true,
    batchMrp: true,
    hsnCode: '1209',
    gstRatePercent: '0',
  },
  TOOL: {
    trackBatch: false,
    trackExpiry: false,
    batchMrp: false,
    hsnCode: '8424',
    gstRatePercent: '18',
  },
  OTHER: {
    trackBatch: false,
    trackExpiry: false,
    batchMrp: false,
    hsnCode: null,
    gstRatePercent: null,
  },
};

export const isAgriKind = (v: string): v is AgriKind =>
  (AGRI_KINDS as readonly string[]).includes(v);

export const isPesticide = (kind: string) => kind === 'PESTICIDE' || kind === 'BIO_PESTICIDE';
export const isFertilizerKind = (kind: string) =>
  kind === 'FERTILIZER' || kind === 'MICRONUTRIENT' || kind === 'BIO_FERTILIZER';

/** Subsidised fertilizer and pesticides are the lines that need a named farmer on the memo (Form M). */
export const needsFarmer = (d: { kind: string; isSubsidised: boolean }) =>
  d.isSubsidised || isPesticide(d.kind);

/** Crop names are kept in Title Case so a search for "paddy" finds "Paddy". */
export function normaliseCrop(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/(^|[\s-])([a-z])/g, (_m, a: string, b: string) => `${a}${b.toUpperCase()}`);
}

export function normaliseCrops(names: readonly string[] | undefined): string[] {
  const out = new Set<string>();
  for (const n of names ?? []) {
    const c = normaliseCrop(n);
    if (c) out.add(c);
  }
  return [...out];
}

// ---------- PoS receipt ----------

/**
 * A 12-digit number (with or without spaces or dashes) is what an Aadhaar number looks like. The app never
 * stores one, not even by mistake in the PoS receipt box.
 */
export function looksLikeAadhaar(value: string): boolean {
  const compact = value.replace(/[\s-]/g, '');
  return /^\d{12}$/.test(compact);
}

export type PosReceiptCheck =
  | { ok: true; value: string | null }
  | { ok: false; code: 'AADHAAR_NOT_ALLOWED' | 'POS_RECEIPT_INVALID'; message: string };

/** The government PoS receipt number: letters, digits, "/" and "-", 3 to 40 characters. Empty means none. */
export function checkPosReceipt(raw: string | undefined | null): PosReceiptCheck {
  const v = (raw ?? '').trim();
  if (!v) return { ok: true, value: null };
  if (looksLikeAadhaar(v)) {
    return {
      ok: false,
      code: 'AADHAAR_NOT_ALLOWED',
      message: 'Do not type an Aadhaar number. Enter the PoS receipt number printed on the receipt',
    };
  }
  const up = v.toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9/-]{2,39}$/.test(up)) {
    return {
      ok: false,
      code: 'POS_RECEIPT_INVALID',
      message: 'The PoS receipt number must be 3 to 40 letters, digits, "/" or "-"',
    };
  }
  return { ok: true, value: up };
}

// ---------- seasons ----------

export interface SeasonSettings {
  /** First and last month (1-12) of the Kharif season. Default June to October. */
  kharif: { from: number; to: number };
  /** Rabi runs across the new year by default: November to March. */
  rabi: { from: number; to: number };
}

export const DEFAULT_SEASONS: SeasonSettings = {
  kharif: { from: 6, to: 10 },
  rabi: { from: 11, to: 3 },
};

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const inSeason = (month: number, s: { from: number; to: number }) =>
  s.from <= s.to ? month >= s.from && month <= s.to : month >= s.from || month <= s.to;

export type SeasonName = 'KHARIF' | 'RABI';

/** The season a date falls in, or null in the gap between seasons (for example April and May). */
export function seasonOf(date: string, s: SeasonSettings = DEFAULT_SEASONS): SeasonName | null {
  const month = Number(date.slice(5, 7));
  if (inSeason(month, s.kharif)) return 'KHARIF';
  if (inSeason(month, s.rabi)) return 'RABI';
  return null;
}

/**
 * Default harvest due date for a credit bill: the last day of the current season. Between seasons it is the
 * end of the next one that starts. Pure date arithmetic on YYYY-MM-DD strings.
 */
export function harvestDueDate(today: string, s: SeasonSettings = DEFAULT_SEASONS): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const endOf = (cfg: { from: number; to: number }, startYear: number) => {
    const endYear = cfg.to < cfg.from ? startYear + 1 : startYear;
    return `${endYear}-${pad(cfg.to)}-${pad(lastDay(endYear, cfg.to))}`;
  };
  for (const cfg of [s.kharif, s.rabi]) {
    if (!inSeason(month, cfg)) continue;
    // a season that wraps the new year and we are in its early months: it started last year
    const startYear = cfg.to < cfg.from && month <= cfg.to ? year - 1 : year;
    return endOf(cfg, startYear);
  }
  // between seasons: the next season to start (smallest forward distance from this month)
  const forward = (cfg: { from: number }) => (cfg.from - month + 12) % 12;
  const next = forward(s.kharif) <= forward(s.rabi) ? s.kharif : s.rabi;
  const startYear = next.from > month ? year : year + 1;
  return endOf(next, startYear);
}

/** Validates the month numbers of the season settings. */
export function validSeasons(s: SeasonSettings): boolean {
  const ok = (n: number) => Number.isInteger(n) && n >= 1 && n <= 12;
  return [s.kharif.from, s.kharif.to, s.rabi.from, s.rabi.to].every(ok);
}

// ---------- reminder ----------

export const DEFAULT_REMINDER_TEMPLATE =
  'Namaste {name}, your balance of Rs. {amount} at {shop} is due on {date}. Please pay at your earliest. Thank you.';

/** Fills {name}, {amount}, {date} and {shop}. Unknown placeholders are left as typed. */
export function renderReminder(
  template: string | null | undefined,
  v: { name: string; amount: string; date: string | null; shop: string },
): string {
  const t = template && template.trim() ? template : DEFAULT_REMINDER_TEMPLATE;
  const map: Record<string, string> = {
    name: v.name,
    amount: v.amount,
    date: v.date ?? 'the harvest',
    shop: v.shop,
  };
  return t.replace(/\{(name|amount|date|shop)\}/g, (_m, k: string) => map[k] ?? '');
}
