import Decimal from 'decimal.js';

/**
 * What a scanned code tells us about a pack. Used to pre-fill forms; the user always confirms.
 *
 * - GS1 codes (the QR / DataMatrix on many medicine packs, and some branded goods):
 *   (01) GTIN, (10) batch, (17) expiry YYMMDD, (11) production date YYMMDD.
 * - Plain text codes ("Batch: AB12 Exp: 08/2027 MRP 45.50") are read by simple rules.
 * - Anything else is treated as a plain barcode number.
 *
 * Dates are returned the way the forms hold them: `expiry` / `made` as "MM/YYYY" (medicines),
 * `expiryIso` as "YYYY-MM-DD" (other products). Money stays a decimal string.
 */
export interface LabelScan {
  /** Best barcode to look the product up by; null when the code carries only text details. */
  barcode: string | null;
  /** Every spelling of the product code worth trying (GTIN-14 and its 13/12/8-digit forms). */
  barcodes: string[];
  batch: string | null;
  expiry: string | null;
  expiryIso: string | null;
  made: string | null;
  mrp: string | null;
  /** link = a web address that is not a GS1 Digital Link; it carries nothing to fill. */
  source: 'gs1' | 'text' | 'plain' | 'link';
}

const GS = '\u001d';

/** Fixed-length application identifiers: AI -> data length. */
const FIXED: Record<string, number> = {
  '00': 18,
  '01': 14,
  '02': 14,
  '11': 6,
  '12': 6,
  '13': 6,
  '15': 6,
  '16': 6,
  '17': 6,
  '20': 2,
};
/** Variable-length application identifiers: AI -> maximum data length. */
const VARIABLE: Record<string, number> = {
  '10': 20,
  '21': 20,
  '22': 20,
  '30': 8,
  '37': 8,
  '240': 30,
  '241': 30,
  '242': 6,
  '250': 30,
  '251': 30,
  '253': 30,
  '254': 20,
  '400': 30,
  '420': 20,
  '421': 15,
};
for (let n = 91; n <= 99; n++) VARIABLE[String(n)] = 90;

const empty = (source: LabelScan['source']): LabelScan => ({
  barcode: null,
  barcodes: [],
  batch: null,
  expiry: null,
  expiryIso: null,
  made: null,
  mrp: null,
  source,
});

function lastDay(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const pad = (n: number) => String(n).padStart(2, '0');

interface Ymd {
  y: number;
  m: number;
  /** null means "the whole month", which is the last day for an expiry. */
  d: number | null;
}

function fmtMonth(v: Ymd): string {
  return `${pad(v.m)}/${v.y}`;
}
function fmtIso(v: Ymd): string {
  return `${v.y}-${pad(v.m)}-${pad(v.d ?? lastDay(v.y, v.m))}`;
}

/** GS1 date YYMMDD; DD 00 means "no day" (the whole month). */
function gs1Date(s: string): Ymd | null {
  if (!/^\d{6}$/.test(s)) return null;
  const y = 2000 + Number(s.slice(0, 2));
  const m = Number(s.slice(2, 4));
  const d = Number(s.slice(4, 6));
  if (m < 1 || m > 12 || d > lastDay(y, m)) return null;
  return { y, m, d: d === 0 ? null : d };
}

/** Mod-10 check of a GTIN (8, 12, 13 or 14 digits). */
export function gtinValid(g: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(g)) return false;
  const digits = g.split('').map(Number);
  const check = digits.pop()!;
  let sum = 0;
  digits.reverse().forEach((n, i) => {
    sum += n * (i % 2 === 0 ? 3 : 1);
  });
  return (10 - (sum % 10)) % 10 === check;
}

/** The ways a shop may have stored the number printed in a GTIN-14. */
function gtinForms(gtin14: string): string[] {
  const forms = [gtin14];
  let t = gtin14;
  // GTIN-14 is the EAN-13 / UPC-A / EAN-8 with leading zeros; stored barcodes are the short form
  while (t.startsWith('0') && t.length > 8) {
    t = t.slice(1);
    if (t.length === 13 || t.length === 12 || t.length === 8) forms.push(t);
  }
  return forms.length > 1 ? [...forms.slice(1), forms[0]!] : forms;
}

type Pairs = [string, string][];

/** "(01)...(17)...(10)..." */
function parseBracketed(s: string): Pairs | null {
  if (!s.startsWith('(')) return null;
  const pairs: Pairs = [];
  const re = /\((\d{2,4})\)([^(]*)/g;
  let m: RegExpExecArray | null;
  let used = 0;
  while ((m = re.exec(s))) {
    pairs.push([m[1]!, m[2]!.split(GS).join('').trim()]);
    used += m[0].length;
  }
  return pairs.length > 0 && used === s.length ? pairs : null;
}

/** "0109...1727083110AB12" with GS between variable fields (scanners often drop it). */
function parseRaw(s: string): Pairs | null {
  const pairs: Pairs = [];
  let i = 0;
  while (i < s.length) {
    if (s[i] === GS) {
      i++;
      continue;
    }
    const a2 = s.slice(i, i + 2);
    const a3 = s.slice(i, i + 3);
    const a4 = s.slice(i, i + 4);
    if (a2 in FIXED) {
      const len = FIXED[a2]!;
      const v = s.slice(i + 2, i + 2 + len);
      if (v.length < len || !/^\d+$/.test(v)) return null;
      pairs.push([a2, v]);
      i += 2 + len;
    } else if (/^3[1-6]\d\d$/.test(a4)) {
      const v = s.slice(i + 4, i + 10);
      if (!/^\d{6}$/.test(v)) return null;
      pairs.push([a4, v]);
      i += 10;
    } else {
      const ai = a2 in VARIABLE ? a2 : a3 in VARIABLE ? a3 : null;
      if (!ai) return null;
      const start = i + ai.length;
      const gs = s.indexOf(GS, start);
      const end = Math.min(gs === -1 ? s.length : gs, start + VARIABLE[ai]!);
      const v = s.slice(start, end);
      if (!v) return null;
      pairs.push([ai, v]);
      i = end;
    }
  }
  return pairs.length > 0 ? pairs : null;
}

function fromPairs(pairs: Pairs): LabelScan | null {
  const out = empty('gs1');
  let found = false;
  for (const [ai, v] of pairs) {
    if (ai === '01' || ai === '02') {
      if (!gtinValid(v)) return null;
      if (ai === '01') {
        out.barcodes = gtinForms(v);
        out.barcode = out.barcodes[0] ?? null;
        found = true;
      }
    } else if (ai === '10') {
      out.batch = v.toUpperCase();
      found = true;
    } else if (ai === '17') {
      const d = gs1Date(v);
      if (d) {
        out.expiry = fmtMonth(d);
        out.expiryIso = fmtIso(d);
        found = true;
      }
    } else if (ai === '11') {
      const d = gs1Date(v);
      if (d) {
        out.made = fmtMonth(d);
        found = true;
      }
    }
  }
  return found ? out : null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "08/2027", "8-27", "15/08/2027", "AUG 2027", "Aug-27". */
export function parseMonthYear(text: string): Ymd | null {
  const t = text.trim();
  let m: RegExpExecArray | null;
  if ((m = /^(?:(\d{1,2})\s*[/\-.]\s*)?(\d{1,2})\s*[/\-.]\s*(\d{4}|\d{2})$/.exec(t))) {
    const y = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const mo = Number(m[2]);
    const d = m[1] ? Number(m[1]) : null;
    if (mo < 1 || mo > 12 || y < 2000 || y > 2100) return null;
    if (d !== null && (d < 1 || d > lastDay(y, mo))) return null;
    return { y, m: mo, d };
  }
  if ((m = /^([A-Za-z]{3})[A-Za-z]*\.?\s*[-/,]?\s*(\d{4}|\d{2})$/.exec(t))) {
    const mo = MONTHS.indexOf(m[1]!.toLowerCase()) + 1;
    const y = m[2]!.length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
    if (mo < 1 || y < 2000 || y > 2100) return null;
    return { y, m: mo, d: null };
  }
  return null;
}

const DATE = String.raw`(\d{1,2}\s*[/\-.]\s*\d{1,2}\s*[/\-.]\s*\d{2,4}|\d{1,2}\s*[/\-.]\s*\d{2,4}|[A-Za-z]{3,9}\.?\s*[-/,]?\s*\d{2,4})`;
const BATCH_RE =
  /\b(?:batch\s*(?:no\.?|number|#)?|b\.?\s*no\.?|lot\s*(?:no\.?)?)\s*[:.-]?\s*([A-Z0-9][A-Z0-9/-]{1,19})\b/i;
const EXP_RE = new RegExp(
  String.raw`\b(?:exp(?:iry)?\.?(?:\s*(?:date|dt\.?))?|use\s*before|best\s*before)\s*[:.\-]?\s*${DATE}`,
  'i',
);
const MFG_RE = new RegExp(
  String.raw`\b(?:mfg|mfd|manufactured|mfg\.?\s*date|pkd|packed(?:\s*on)?)\.?\s*[:.\-]?\s*${DATE}`,
  'i',
);
const MRP_RE =
  /\b(?:m\.?\s*r\.?\s*p\.?|price)\s*(?:rs\.?|₹|inr)?\s*[:.-]?\s*(?:rs\.?|₹)?\s*(\d{1,6}(?:\.\d{1,2})?)/i;

/** Labelled text: "Batch No: AB12  Exp: 08/2027  MRP: Rs. 45.50". Exported for the photo (OCR) step. */
export function parseLabelText(text: string): LabelScan | null {
  const out = empty('text');
  let found = false;
  const b = BATCH_RE.exec(text);
  // "Batch Exp 08/27" must not read "Exp" as a batch
  if (b && !/^(exp|mfg|mfd|mrp)/i.test(b[1]!)) {
    out.batch = b[1]!.toUpperCase();
    found = true;
  }
  const e = EXP_RE.exec(text);
  const ed = e ? parseMonthYear(e[1]!) : null;
  if (ed) {
    out.expiry = fmtMonth(ed);
    out.expiryIso = fmtIso(ed);
    found = true;
  }
  const f = MFG_RE.exec(text);
  const fd = f ? parseMonthYear(f[1]!) : null;
  if (fd) {
    out.made = fmtMonth(fd);
    found = true;
  }
  const p = MRP_RE.exec(text);
  if (p && new Decimal(p[1]!).gt(0)) {
    out.mrp = new Decimal(p[1]!).toFixed(2);
    found = true;
  }
  return found ? out : null;
}

/** Reads one scanned code. Never throws; an unreadable code comes back as a plain barcode. */
export function parseLabelCode(raw: string): LabelScan {
  // drop the symbology identifier some scanners prefix, e.g. "]d2" (DataMatrix GS1)
  const s = raw.replace(/^\][A-Za-z]\d/, '').trim();
  const plain = (): LabelScan => ({
    ...empty('plain'),
    barcode: raw.trim(),
    barcodes: [raw.trim()],
  });
  if (!s) return plain();

  if (/^(https?:\/\/|www\.)/i.test(s)) {
    // a GS1 Digital Link carries the product code (and sometimes batch / expiry) in the URL;
    // any other link (leaflet, anti-fake check, "ask us") is not a product code at all
    return digitalLink(s) ?? empty('link');
  }
  const pairs = parseBracketed(s) ?? (/^\d/.test(s) ? parseRaw(s) : null);
  if (pairs) {
    const g = fromPairs(pairs);
    if (g) return g;
  }
  if (/[A-Za-z]/.test(s) && /\s|:/.test(s)) {
    const t = parseLabelText(s);
    if (t) return t;
  }
  return plain();
}

/** "https://x.com/01/08901107041144/10/AB12/21/XYZ?17=270831" (GS1 Digital Link). */
function digitalLink(url: string): LabelScan | null {
  const [path = '', search = ''] = url.replace(/^[a-z]+:\/\/[^/]+/i, '').split('?');
  const parts = path.split('/').filter(Boolean);
  const pairs: Pairs = [];
  // short names some links use instead of the numbers
  const alias: Record<string, string> = { gtin: '01', lot: '10', ser: '21', exp: '17' };
  for (let i = 0; i + 1 < parts.length; i++) {
    const ai = alias[parts[i]!.toLowerCase()] ?? parts[i]!;
    if (ai === '01' && /^\d{14}$/.test(parts[i + 1]!)) {
      // everything from the GTIN on is AI / value pairs
      for (let j = i; j + 1 < parts.length; j += 2) {
        const a = alias[parts[j]!.toLowerCase()] ?? parts[j]!;
        pairs.push([a, decodeURIComponent(parts[j + 1]!)]);
      }
      break;
    }
  }
  if (pairs.length === 0) return null;
  for (const kv of search.split('&')) {
    const [k = '', v = ''] = kv.split('=');
    const a = alias[k.toLowerCase()] ?? k;
    if (/^\d{2,4}$/.test(a) && v) pairs.push([a, decodeURIComponent(v)]);
  }
  return fromPairs(pairs);
}

/** A short message when the code gave nothing to fill, else null. */
export function scanProblem(l: LabelScan): string | null {
  if (l.barcode || hasPackDetails(l)) return null;
  return l.source === 'link'
    ? 'That QR code is a web link (for checking the medicine or reading about it), not the product barcode. Scan the barcode with lines on the box, or type the details.'
    : 'Nothing could be read from that code. Type the details from the pack.';
}

/** True when the code carried anything beyond the product number. */
export function hasPackDetails(l: LabelScan): boolean {
  return !!(l.batch || l.expiry || l.made || l.mrp);
}

/** "batch AB12, expiry 08/2027" for a confirmation line. */
export function describeScan(l: LabelScan): string {
  return [
    l.batch ? `batch ${l.batch}` : '',
    l.expiry ? `expiry ${l.expiry}` : '',
    l.made ? `made ${l.made}` : '',
    l.mrp ? `MRP ₹${l.mrp}` : '',
  ]
    .filter(Boolean)
    .join(', ');
}
