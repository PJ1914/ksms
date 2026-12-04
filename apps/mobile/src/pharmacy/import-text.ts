/** Turns a pasted medicine list (copied from Excel/Sheets, or CSV) into rows for POST /pharmacy/medicines/import. */

export interface ImportRow {
  name: string;
  genericName: string;
  form: 'TABLET' | 'CAPSULE' | 'SYRUP' | 'INJECTION' | 'OINTMENT' | 'OTHER';
  strength?: string;
  manufacturer?: string;
  packQuantity?: number;
  schedule?: 'NONE' | 'G' | 'H' | 'H1' | 'C' | 'X';
  gstRatePercent?: string;
  hsnCode?: string;
  defaultDiscountPercent?: string;
  minStockLevel?: string;
  barcode?: string;
}
export interface ImportParse {
  rows: ImportRow[];
  /** Lines that could not be used, with the reason (line numbers start at 1 as in the pasted text). */
  problems: { line: number; message: string }[];
}

const COLUMNS = [
  'name',
  'salt',
  'strength',
  'form',
  'pack',
  'manufacturer',
  'schedule',
  'gst',
  'hsn',
  'discount',
  'minstock',
  'barcode',
] as const;
type Column = (typeof COLUMNS)[number];

const ALIASES: Record<string, Column> = {
  name: 'name',
  brand: 'name',
  brandname: 'name',
  medicine: 'name',
  salt: 'salt',
  generic: 'salt',
  genericname: 'salt',
  saltname: 'salt',
  composition: 'salt',
  strength: 'strength',
  form: 'form',
  type: 'form',
  pack: 'pack',
  packsize: 'pack',
  packquantity: 'pack',
  stripsize: 'pack',
  manufacturer: 'manufacturer',
  company: 'manufacturer',
  maker: 'manufacturer',
  schedule: 'schedule',
  gst: 'gst',
  gstrate: 'gst',
  gstpercent: 'gst',
  hsn: 'hsn',
  hsncode: 'hsn',
  discount: 'discount',
  minstock: 'minstock',
  alertlevel: 'minstock',
  reorderlevel: 'minstock',
  barcode: 'barcode',
};

const FORMS: Record<string, ImportRow['form']> = {
  tablet: 'TABLET',
  tablets: 'TABLET',
  tab: 'TABLET',
  capsule: 'CAPSULE',
  capsules: 'CAPSULE',
  cap: 'CAPSULE',
  syrup: 'SYRUP',
  suspension: 'SYRUP',
  liquid: 'SYRUP',
  injection: 'INJECTION',
  inj: 'INJECTION',
  vial: 'INJECTION',
  ointment: 'OINTMENT',
  cream: 'OINTMENT',
  gel: 'OINTMENT',
  other: 'OTHER',
};

/** One line split on the delimiter, honouring "quoted, values". */
function splitLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, '');

export function parseMedicineList(text: string): ImportParse {
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .map((l, i) => ({ text: l, line: i + 1 }))
    .filter((l) => l.text.trim() !== '');
  const rows: ImportRow[] = [];
  const problems: ImportParse['problems'] = [];
  if (lines.length === 0) return { rows, problems };

  const first = lines[0]!.text;
  const delim = first.includes('\t')
    ? '\t'
    : first.split(';').length > first.split(',').length
      ? ';'
      : ',';

  let order: Column[] = [...COLUMNS];
  const head = splitLine(first, delim).map((h) => ALIASES[norm(h)]);
  let start = 0;
  if (head.includes('name')) {
    order = head.map((h, i) => h ?? (`skip${i}` as Column));
    start = 1;
  }

  for (const { text: raw, line } of lines.slice(start)) {
    const cells = splitLine(raw, delim);
    const get = (c: Column) => {
      const i = order.indexOf(c);
      return i >= 0 ? (cells[i] ?? '').trim() : '';
    };
    const name = get('name');
    const salt = get('salt');
    if (name.length < 2) {
      problems.push({ line, message: 'Brand name is missing' });
      continue;
    }
    if (salt.length < 2) {
      problems.push({ line, message: `${name}: salt / generic name is missing` });
      continue;
    }
    const formText = get('form').toLowerCase();
    const form = formText ? FORMS[formText] : 'TABLET';
    if (!form) {
      problems.push({
        line,
        message: `${name}: form "${get('form')}" is not one of tablet, capsule, syrup, injection, ointment`,
      });
      continue;
    }
    const row: ImportRow = { name, genericName: salt, form };
    if (get('strength')) row.strength = get('strength');
    if (get('manufacturer')) row.manufacturer = get('manufacturer');

    const pack = get('pack').replace(/\D/g, '');
    if (get('pack') && !pack) {
      problems.push({ line, message: `${name}: pack size must be a number` });
      continue;
    }
    if (pack && (form === 'TABLET' || form === 'CAPSULE')) {
      const n = parseInt(pack, 10);
      if (n < 1 || n > 1000) {
        problems.push({ line, message: `${name}: pack size must be 1 to 1000` });
        continue;
      }
      row.packQuantity = n;
    }

    const sched = get('schedule').toUpperCase().replace(/\s/g, '');
    if (sched) {
      const s = sched === 'OTC' || sched === 'NA' || sched === '-' ? 'NONE' : sched;
      if (!['NONE', 'G', 'H', 'H1', 'C', 'X'].includes(s)) {
        problems.push({
          line,
          message: `${name}: schedule "${get('schedule')}" is not OTC, G, H, H1, C or X`,
        });
        continue;
      }
      row.schedule = s as ImportRow['schedule'];
    }
    const num = (v: string) => /^\d{1,3}(\.\d{1,4})?$/.test(v.replace('%', ''));
    for (const [col, key, label] of [
      ['gst', 'gstRatePercent', 'GST'],
      ['discount', 'defaultDiscountPercent', 'Discount'],
    ] as const) {
      const v = get(col).replace('%', '');
      if (!v) continue;
      if (!num(v)) {
        problems.push({ line, message: `${name}: ${label} must be a percent like 12` });
        continue;
      }
      row[key] = v;
    }
    if (get('hsn')) {
      if (!/^\d{4,8}$/.test(get('hsn'))) {
        problems.push({ line, message: `${name}: HSN must be 4 to 8 digits` });
        continue;
      }
      row.hsnCode = get('hsn');
    }
    if (get('minstock')) {
      if (!/^\d{1,9}(\.\d{1,3})?$/.test(get('minstock'))) {
        problems.push({ line, message: `${name}: alert level must be a number` });
        continue;
      }
      row.minStockLevel = get('minstock');
    }
    if (get('barcode')) row.barcode = get('barcode');
    // a problem already reported for this line must not also add the row
    if (problems.some((p) => p.line === line)) continue;
    rows.push(row);
  }
  return { rows, problems };
}
