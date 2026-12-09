/**
 * Cleaning rules for the shared medicine catalogue (docs/architecture/MEDICINE_CATALOGUE.md section 3).
 * Pure functions, used by the one-time import script and covered by clean.spec.ts. No I/O here.
 */

/** The forms the shop app understands (same as pharmacy MEDICINE_FORMS). */
export type CatalogueForm = 'TABLET' | 'CAPSULE' | 'SYRUP' | 'INJECTION' | 'OINTMENT' | 'OTHER';

/** Tidy free text: Unicode compatibility forms, plain dashes and quotes, no control characters, single spaces. */
export function tidy(value: string | null | undefined): string {
  if (!value) return '';
  return (
    value
      .normalize('NFKC')
      .replace(/[\u2010-\u2015\u2212]/g, '-')
      .replace(/[\u2018\u2019\u201B]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      // control characters and zero-width spaces become a plain space
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/** Search key: lower case letters and digits only, so "Dolo-650", "dolo 650" and "DOLO650" all match. */
export function searchKey(value: string): string {
  return tidy(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

/**
 * Key used to merge spellings of the same company ("Sun Pharma Ltd." / "Sun Pharma  Ltd" /
 * "Sun Pharma Limited"). The most common spelling is shown.
 */
export function companyKey(value: string): string {
  return tidy(value)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[.,()'"]/g, ' ')
    .replace(/\blimited\b/g, 'ltd')
    .replace(/\bprivate\b/g, 'pvt')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface Pack {
  /** Cleaned label as printed, e.g. "strip of 10 tablets". */
  label: string;
  /** strip, bottle, vial, tube, ... */
  container: string;
  /** How many units (10 tablets, 100 ml). Null when the label has no number. */
  quantity: string | null;
  /** tablets, ml syrup, gm cream, ... */
  unit: string;
}

const PACK_RE = /^(.*?)\s+of\s+(\d+(?:\.\d+)?)\s*(.*)$/i;

/** "strip of 10 tablets" -> { container: strip, quantity: 10, unit: tablets }. Unknown shapes keep the label only. */
export function parsePack(raw: string): Pack | null {
  const label = tidy(raw).toLowerCase();
  if (!label) return null;
  const m = PACK_RE.exec(label);
  if (!m) return { label, container: '', quantity: null, unit: '' };
  return { label, container: m[1]!.trim(), quantity: m[2]!, unit: m[3]!.trim() };
}

const INJECTION_CONTAINERS = /vial|ampoule|syringe|pen|penfill|cartridge/;
const TOPICAL_UNITS =
  /cream|ointment|gel|lotion|soap|shampoo|dusting powder|wash|spray|paint|scrub|serum|patch|roll-?on/;

/** The app form, from the pack unit first and the last word of the brand name second. */
export function formOf(pack: Pack | null, name: string): CatalogueForm {
  const unit = pack?.unit ?? '';
  const last = tidy(name).toLowerCase();
  const text = `${unit} ${last}`;
  if (/\btablets?\b/.test(unit)) return 'TABLET';
  if (/\bcapsules?\b|rotacap/.test(unit)) return 'CAPSULE';
  if (/injection|infusion/.test(unit) || INJECTION_CONTAINERS.test(pack?.container ?? ''))
    return 'INJECTION';
  if (/syrup|suspension|oral solution|oral drops|expectorant|liquid|elixir|linctus/.test(unit))
    return 'SYRUP';
  if (/\b(cream|ointment|gel)\b/.test(unit)) return 'OINTMENT';
  if (!unit) {
    if (/\btablet\b/.test(text)) return 'TABLET';
    if (/\bcapsule\b/.test(text)) return 'CAPSULE';
    if (/\b(syrup|suspension)\b/.test(text)) return 'SYRUP';
    if (/\b(injection|infusion)\b/.test(text)) return 'INJECTION';
    if (/\b(cream|ointment|gel)\b/.test(text)) return 'OINTMENT';
  }
  return 'OTHER';
}

/** Readable dosage form from the pack unit: "tablet sr" -> "Tablet SR", "ml eye drop" -> "Eye Drop". */
export function dosageFormOf(pack: Pack | null, form: CatalogueForm): string {
  const unit = (pack?.unit ?? '').replace(/^(ml|gm|g|mg|l|kg|mcg)\b\s*/, '').trim();
  const words = unit
    .replace(/\btablets\b/, 'tablet')
    .replace(/\bcapsules\b/, 'capsule')
    .split(' ')
    .filter(Boolean)
    .map((w) => (w.length <= 2 ? w.toUpperCase() : w[0]!.toUpperCase() + w.slice(1)));
  const text = words.join(' ').slice(0, 60);
  return text || form.charAt(0) + form.slice(1).toLowerCase();
}

/** External-use products are mostly outside Schedule H unless they contain a steroid (Schedule H, note 2 and 4). */
export function isTopical(pack: Pack | null): boolean {
  return TOPICAL_UNITS.test(pack?.unit ?? '');
}

export interface Salt {
  name: string;
  strength: string | null;
}

/** Split "Amoxycillin  (500mg) +  Clavulanic Acid (125mg)" into salts, ignoring "+" inside brackets. */
export function parseComposition(raw: string): Salt[] {
  const text = tidy(raw);
  if (!text) return [];
  const parts: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === '+' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  return parts
    .map((p) => tidy(p))
    .filter(Boolean)
    .map((p) => {
      const m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(p);
      const name = tidy(m ? m[1] : p);
      const strength = m ? tidy(m[2]).replace(/\s+/g, '') : '';
      return {
        name: name || p,
        strength: strength && strength.toLowerCase() !== 'na' ? strength : null,
      };
    });
}

export interface CompositionResult {
  salts: Salt[];
  /**
   * True when only the two short columns were filled and both were used: the dataset keeps at most two salts
   * there, so a third salt may be missing. The app then says "check the salts on the strip".
   */
  incomplete: boolean;
  /** Canonical text, e.g. "Amoxycillin (500mg) + Clavulanic Acid (125mg)". Unique key of a composition. */
  text: string;
}

/** Full composition when the dataset has it; otherwise the two short columns, flagged as possibly incomplete. */
export function compositionOf(full: string, short1: string, short2: string): CompositionResult {
  const fromFull = parseComposition(full);
  const salts =
    fromFull.length > 0 ? fromFull : [...parseComposition(short1), ...parseComposition(short2)];
  const incomplete = fromFull.length === 0 && tidy(short2) !== '';
  const text = salts.map((s) => (s.strength ? `${s.name} (${s.strength})` : s.name)).join(' + ');
  return { salts, incomplete, text };
}

/** Fit "a + b + c" into max characters without cutting a word in half. */
export function fitJoined(values: string[], max: number): string {
  const joined = values.join(' + ');
  if (joined.length <= max) return joined;
  let out = '';
  for (const v of values) {
    const next = out ? `${out} + ${v}` : v;
    if (next.length + 4 > max) break;
    out = next;
  }
  return out ? `${out} ...` : joined.slice(0, max);
}
