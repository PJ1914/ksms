import Decimal from 'decimal.js';
import { rupeesInWords } from './amount-words';

/**
 * Dependency-free PDF 1.4 generator using the built-in Helvetica / Helvetica-Bold fonts (every PDF viewer and
 * every printer knows them, so nothing needs embedding). Produces A4 invoices with 14 mm margins, which every
 * office and thermal-to-A4 printer can print without clipping. Text is laid out with real font metrics so
 * right-aligned and centred text lines up exactly.
 */

const AGRI_FORMS = new Set(['FERTILIZER', 'PESTICIDE', 'SEED']);

export interface InvoicePdfSeller {
  organizationName: string;
  legalName: string | null;
  branchName: string;
  branchCode: string;
  addressLine: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  stateCode: string | null;
  gstin: string | null;
  pan: string | null;
  phone: string | null;
  /** Medical shops: drug licences and the registered pharmacist, frozen on the bill (Rule 65). */
  licences?: { form: string; number: string; validUntil: string | null }[];
  pharmacist?: { name: string; registrationNo: string } | null;
}

export interface InvoicePdfBuyer {
  name: string;
  phone: string | null;
  gstin: string | null;
  stateCode: string | null;
  addressLine: string | null;
  /** Agri shops: the farmer's village (Form M asks for it). */
  village?: string | null;
}

export interface InvoicePdfLine {
  name: string;
  hsn: string | null;
  quantity: string;
  unitCode: string;
  unitPrice: string;
  discount: string;
  taxableValue: string;
  taxRatePercent: string;
  cgst: string;
  sgst: string;
  igst: string;
  lineTotal: string;
  /** Medicines: what was handed over. */
  batchNumber?: string | null;
  expiry?: string | null;
  manufacturer?: string | null;
  mrp?: string | null;
  /** Agri shops: what is in it, e.g. "Chlorpyrifos 20% EC". */
  composition?: string | null;
}

export interface InvoicePdfPrescription {
  prescriberName: string;
  prescriberRegNo: string | null;
  patientName: string;
  patientAddress: string;
  prescriptionDate: string;
}

export interface InvoicePdfTotals {
  subtotal: string;
  discountTotal: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  taxTotal: string;
  roundOff: string;
  total: string;
  paidTotal: string;
  creditAmount: string;
  taxMode: string;
  placeOfSupplyStateCode: string | null;
  interState: boolean;
  /** Agri shops: the government PoS receipt number and when the credit is due. */
  posReceiptNo?: string;
  harvestDueDate?: string;
  lines: InvoicePdfLine[];
}

export interface InvoicePdfData {
  invoiceNumber: string;
  saleNumber: string;
  type: 'NORMAL' | 'GST' | 'BILL_OF_SUPPLY';
  status: 'ISSUED' | 'CANCELLED';
  issuedAt: Date | string;
  seller: InvoicePdfSeller;
  buyer: InvoicePdfBuyer | null;
  totals: InvoicePdfTotals;
  prescription?: InvoicePdfPrescription | null;
}

// Helvetica widths (1/1000 em) for ASCII 32..126
const W_REG = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667,
  611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500,
  222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const W_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667,
  611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556,
  278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

/** Replaces anything the built-in font cannot show with plain ASCII. */
function clean(input: string): string {
  return input
    .replace(/₹/g, 'Rs. ')
    .replace(/[—–]/g, '-')
    .replace(/[^\x20-\x7E]/g, '?');
}

/** Escapes cleaned text for a PDF literal string `(...)`. */
function esc(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/** Width in points of cleaned text. */
function widthOf(s: string, bold: boolean, size: number): number {
  const table = bold ? W_BOLD : W_REG;
  let w = 0;
  for (const ch of s) {
    const code = ch.charCodeAt(0);
    w += table[code - 32] ?? 556;
  }
  return (w * size) / 1000;
}

/** Greedy word wrap to a width, at most `maxLines` lines (the last is cut with a dot when it still overflows). */
function wrapText(
  raw: string,
  maxW: number,
  bold: boolean,
  size: number,
  maxLines: number,
): string[] {
  const text = clean(raw).trim();
  if (widthOf(text, bold, size) <= maxW) return [text];
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  const push = (s: string) => lines.push(s);
  for (let word of words) {
    // a single word wider than the column is broken by characters
    while (widthOf(word, bold, size) > maxW) {
      let cut = word.length - 1;
      while (cut > 1 && widthOf(word.slice(0, cut), bold, size) > maxW) cut--;
      if (cur) {
        push(cur);
        cur = '';
      }
      push(word.slice(0, cut));
      word = word.slice(cut);
    }
    const next = cur ? `${cur} ${word}` : word;
    if (widthOf(next, bold, size) <= maxW) cur = next;
    else {
      push(cur);
      cur = word;
    }
  }
  if (cur || lines.length === 0) push(cur);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1]!;
  while (last.length > 1 && widthOf(`${last}.`, bold, size) > maxW) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last}.`;
  return kept;
}

function titleFor(type: InvoicePdfData['type']): string {
  if (type === 'GST') return 'TAX INVOICE';
  if (type === 'BILL_OF_SUPPLY') return 'BILL OF SUPPLY';
  return 'RETAIL INVOICE';
}

/** An instant as the India-time date and minute, e.g. "2026-11-19 00:30 IST" (invoices are dated in India time). */
export function formatIssuedAt(value: Date | string): string {
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return String(value);
  return `${new Date(t + 5.5 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ')} IST`;
}

// ---- page geometry (A4, points). 40 pt = 14 mm margin: inside the printable area of every printer.
const PAGE_W = 595;
const PAGE_H = 842;
const LEFT = 40;
const RIGHT = 555;
const CENTER = PAGE_W / 2;
const PAGE_TOP = 800;
const PAGE_BOTTOM = 62; // nothing but the page number is drawn below this

const INK = '0.08 0.14 0.11';
const MUTED = '0.38 0.44 0.40';
const LINE = '0.74 0.79 0.76';
const HAIR = '0.88 0.91 0.89';
const HEAD_BG = '0.93 0.95 0.94';
const RED = '0.69 0.15 0.13';

const f2 = (n: number) => n.toFixed(1);

type Align = 'left' | 'right' | 'center';
interface TextOpts {
  bold?: boolean;
  size?: number;
  color?: string;
  align?: Align;
}

function textOp(x: number, y: number, raw: string, o: TextOpts = {}): string {
  const bold = o.bold ?? false;
  const size = o.size ?? 9;
  const s = clean(raw);
  const w = widthOf(s, bold, size);
  const px = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
  return `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${o.color ?? INK} rg 1 0 0 1 ${f2(Math.max(0, px))} ${f2(y)} Tm (${esc(s)}) Tj ET`;
}

/**
 * Draws the invoice on as many A4 pages as the bill needs: every line of the bill appears, the table header repeats
 * on each page, the totals follow the last line, and every page carries "Page i of n".
 */
export function renderInvoicePdf(inv: InvoicePdfData): Buffer {
  const pages: string[][] = [];
  let ops: string[] = [];
  let y = PAGE_TOP;

  const text = (x: number, yy: number, str: string, o?: TextOpts) =>
    ops.push(textOp(x, yy, str, o));
  const hline = (yy: number, x1 = LEFT, x2 = RIGHT, w = 0.7, color = LINE) =>
    ops.push(`${color} RG ${w} w ${f2(x1)} ${f2(yy)} m ${f2(x2)} ${f2(yy)} l S`);
  const vline = (x: number, y1: number, y2: number) =>
    ops.push(`${LINE} RG 0.7 w ${f2(x)} ${f2(y1)} m ${f2(x)} ${f2(y2)} l S`);

  const cancelled = inv.status === 'CANCELLED';
  const shopTitle = inv.seller.legalName ?? inv.seller.organizationName;
  const showGst = inv.type === 'GST' || new Decimal(inv.totals.taxTotal).gt(0);

  // Column right-edges (numbers) and the width the item name may use
  const cols = showGst
    ? { qty: 285, rate: 350, disc: 410, gst: 466, amt: 549, itemRight: 223 }
    : { qty: 345, rate: 425, disc: 490, gst: 0, amt: 549, itemRight: 283 };
  const NAME_X = 70;
  const nameW = cols.itemRight - NAME_X;

  const tableHeader = () => {
    const h = 22;
    ops.push(`${HEAD_BG} rg ${LEFT} ${f2(y - h)} ${RIGHT - LEFT} ${h} re f`);
    ops.push(`${LINE} RG 0.7 w ${LEFT} ${f2(y - h)} ${RIGHT - LEFT} ${h} re S`);
    const base = y - 15;
    const head: TextOpts = { bold: true, size: 8, color: MUTED };
    text(46, base, '#', head);
    text(NAME_X, base, 'Item', head);
    text(cols.qty, base, 'Qty', { ...head, align: 'right' });
    text(cols.rate, base, 'Rate', { ...head, align: 'right' });
    text(cols.disc, base, 'Disc.', { ...head, align: 'right' });
    if (showGst) text(cols.gst, base, 'GST', { ...head, align: 'right' });
    text(cols.amt, base, 'Amount', { ...head, align: 'right' });
    y -= h;
  };

  const startContinuationPage = () => {
    pages.push(ops);
    ops = [];
    y = PAGE_TOP;
    text(LEFT, y, shopTitle, { bold: true, size: 12 });
    text(RIGHT, y, `${titleFor(inv.type)} (continued)`, { bold: true, size: 11, align: 'right' });
    y -= 15;
    text(LEFT, y, `Invoice No: ${inv.invoiceNumber}`, { bold: true, size: 9 });
    if (cancelled)
      text(RIGHT, y, 'CANCELLED', { bold: true, size: 11, color: RED, align: 'right' });
    y -= 12;
    hline(y, LEFT, RIGHT, 1);
    y -= 14;
    tableHeader();
  };

  // ---- first page: shop header, title band, bill-to and invoice details
  text(CENTER, y, shopTitle, { bold: true, size: 18, align: 'center' });
  y -= 15;
  const addr = [
    inv.seller.addressLine,
    [inv.seller.city, inv.seller.state].filter(Boolean).join(', '),
    inv.seller.pincode,
  ]
    .filter(Boolean)
    .join(' - ');
  const addrLines = wrapText(addr || inv.seller.branchName, 470, false, 9, 2);
  for (const l of addrLines) {
    text(CENTER, y, l, { size: 9, color: MUTED, align: 'center' });
    y -= 12;
  }
  if (inv.seller.phone) {
    text(CENTER, y, `Phone: ${inv.seller.phone}`, { size: 9, color: MUTED, align: 'center' });
    y -= 12;
  }
  if (inv.seller.gstin) {
    text(
      CENTER,
      y,
      `GSTIN: ${inv.seller.gstin}${inv.seller.stateCode ? `   |   State Code: ${inv.seller.stateCode}` : ''}`,
      { bold: true, size: 9, align: 'center' },
    );
    y -= 12;
  }
  if (inv.seller.licences?.length) {
    const lic = inv.seller.licences
      .map(
        (l) =>
          `${l.form.replace('_', ' ')}: ${l.number}${l.validUntil ? ` (valid to ${l.validUntil})` : ''}`,
      )
      .join('   |   ');
    // agri licences print as "Licence", drug licences as "Drug Licence"
    const agriLicence = inv.seller.licences.every((l) => AGRI_FORMS.has(l.form));
    for (const l of wrapText(
      `${agriLicence ? 'Licence' : 'Drug Licence'} ${lic}`,
      470,
      false,
      8,
      2,
    )) {
      text(CENTER, y, l, { size: 8, align: 'center' });
      y -= 11;
    }
  }
  if (inv.seller.pharmacist) {
    text(
      CENTER,
      y,
      `Registered Pharmacist: ${inv.seller.pharmacist.name} (Reg. No. ${inv.seller.pharmacist.registrationNo})`,
      { size: 8, align: 'center' },
    );
    y -= 11;
  }
  y -= 4;
  hline(y, LEFT, RIGHT, 1.4, INK);
  text(CENTER, y - 17, titleFor(inv.type), { bold: true, size: 12, align: 'center' });
  if (cancelled)
    text(RIGHT, y - 17, 'CANCELLED', { bold: true, size: 11, color: RED, align: 'right' });
  y -= 26;
  hline(y, LEFT, RIGHT, 1.4, INK);
  y -= 18;

  // left: bill to; right: invoice facts
  const left: { s: string; o: TextOpts }[] = [];
  if (inv.buyer) {
    left.push({ s: inv.buyer.name, o: { bold: true, size: 11 } });
    if (inv.buyer.phone) left.push({ s: `Phone: ${inv.buyer.phone}`, o: { color: MUTED } });
    if (inv.buyer.gstin) left.push({ s: `GSTIN: ${inv.buyer.gstin}`, o: { color: MUTED } });
    if (inv.buyer.addressLine) {
      for (const l of wrapText(inv.buyer.addressLine, 230, false, 9, 2))
        left.push({ s: l, o: { color: MUTED } });
    }
    if (inv.buyer.village) left.push({ s: `Village: ${inv.buyer.village}`, o: { color: MUTED } });
  } else {
    left.push({ s: 'Walk-in Customer', o: { bold: true, size: 11 } });
  }
  if (inv.prescription) {
    const rx = inv.prescription;
    left.push({ s: `Patient: ${rx.patientName}`, o: { size: 9 } });
    for (const l of wrapText(rx.patientAddress, 230, false, 8, 2))
      left.push({ s: l, o: { size: 8, color: MUTED } });
    left.push({
      s: `Dr. ${rx.prescriberName}${rx.prescriberRegNo ? ` (Reg. ${rx.prescriberRegNo})` : ''}  Rx dt ${rx.prescriptionDate}`,
      o: { size: 8, color: MUTED },
    });
  }
  const right: { s: string; o: TextOpts }[] = [
    { s: `Invoice No: ${inv.invoiceNumber}`, o: { bold: true, size: 10 } },
    { s: `Date: ${formatIssuedAt(inv.issuedAt)}`, o: { color: MUTED } },
    { s: `Bill No: ${inv.saleNumber}`, o: { color: MUTED } },
    {
      s: `Status: ${inv.status}${inv.totals.placeOfSupplyStateCode ? `  |  Place of Supply: ${inv.totals.placeOfSupplyStateCode}` : ''}`,
      o: cancelled ? { bold: true, color: RED } : { color: MUTED },
    },
  ];
  if (inv.totals.posReceiptNo)
    right.push({ s: `PoS receipt no: ${inv.totals.posReceiptNo}`, o: { color: MUTED } });
  if (inv.totals.harvestDueDate)
    right.push({ s: `Credit due on: ${inv.totals.harvestDueDate}`, o: { color: MUTED } });
  // Rule 46 asks every tax invoice to say whether the tax is payable on reverse charge; retail sales are not.
  if (inv.type === 'GST')
    right.push({ s: 'Tax payable on reverse charge: No', o: { color: MUTED } });

  text(LEFT, y, 'BILL TO', { bold: true, size: 8, color: MUTED });
  let ly = y - 14;
  for (const l of left) {
    text(LEFT, ly, l.s, l.o);
    ly -= 13;
  }
  let ry = y - 14;
  for (const r of right) {
    text(RIGHT, ry, r.s, { ...r.o, align: 'right' });
    ry -= 13;
  }
  y = Math.min(ly, ry) - 4;
  tableHeader();

  // ---- the lines: a new page whenever the next one would not fit
  inv.totals.lines.forEach((l, idx) => {
    const nameLines = wrapText(l.name, nameW, true, 9, 3);
    const detail = [
      l.batchNumber ? `Batch ${l.batchNumber}` : '',
      l.expiry ? `Exp ${l.expiry.slice(0, 7)}` : '',
      l.mrp ? `MRP ${l.mrp}` : '',
      l.manufacturer ?? '',
    ]
      .filter(Boolean)
      .join('  ');
    const compLines = l.composition ? wrapText(l.composition, nameW, false, 7.5, 2) : [];
    const n = nameLines.length + (l.hsn ? 1 : 0) + compLines.length + (detail ? 1 : 0);
    const rowH = 12 * n + 9;
    if (y - rowH < PAGE_BOTTOM) startContinuationPage();
    const base = y - 14;
    text(46, base, String(idx + 1), { size: 9 });
    nameLines.forEach((nl, i) => text(NAME_X, base - 12 * i, nl, { bold: true, size: 9 }));
    if (l.hsn)
      text(NAME_X, base - 12 * nameLines.length, `HSN ${l.hsn}`, { size: 7.5, color: MUTED });
    compLines.forEach((cl, i) =>
      text(NAME_X, base - 12 * (nameLines.length + (l.hsn ? 1 : 0) + i), cl, {
        size: 7.5,
        color: MUTED,
      }),
    );
    if (detail)
      text(NAME_X, base - 12 * (nameLines.length + (l.hsn ? 1 : 0) + compLines.length), detail, {
        size: 7.5,
        color: MUTED,
      });
    text(cols.qty, base, `${new Decimal(l.quantity).toFixed()} ${l.unitCode}`, {
      size: 9,
      align: 'right',
    });
    text(cols.rate, base, l.unitPrice, { size: 9, align: 'right' });
    text(cols.disc, base, new Decimal(l.discount).gt(0) ? l.discount : '-', {
      size: 9,
      align: 'right',
    });
    if (showGst)
      text(cols.gst, base, `${new Decimal(l.taxRatePercent).toFixed()}%`, {
        size: 9,
        align: 'right',
      });
    text(cols.amt, base, l.lineTotal, { bold: true, size: 9, align: 'right' });
    vline(LEFT, y, y - rowH);
    vline(RIGHT, y, y - rowH);
    hline(y - rowH, LEFT, RIGHT, 0.7, HAIR);
    y -= rowH;
  });
  hline(y, LEFT, RIGHT, 0.7, LINE);

  // ---- totals block: amount in words + payment on the left, figures on the right
  const t = inv.totals;
  const figures: { label: string; val: string; bold?: boolean }[] = [
    { label: 'Subtotal:', val: t.subtotal },
  ];
  if (t.discountTotal !== '0.00') figures.push({ label: 'Discount:', val: `- ${t.discountTotal}` });
  if (showGst) figures.push({ label: 'Taxable Value:', val: t.taxableTotal });
  if (inv.type === 'GST' || new Decimal(t.taxTotal).gt(0)) {
    if (t.interState) figures.push({ label: 'IGST:', val: t.igstTotal });
    else {
      figures.push({ label: 'CGST:', val: t.cgstTotal });
      figures.push({ label: 'SGST:', val: t.sgstTotal });
    }
  }
  if (t.roundOff !== '0.00') figures.push({ label: 'Round Off:', val: t.roundOff });

  const wordLines = wrapText(rupeesInWords(t.total), 255, true, 10, 3);
  const hasCredit = t.creditAmount !== '0.00';
  const leftH = 14 + 13 * wordLines.length + 10 + 14 + 13 * (hasCredit ? 2 : 1);
  const rightH = 8 + 14 * figures.length + 40 + 14 + (hasCredit ? 14 : 0);
  const need = Math.max(leftH, rightH) + 62; // + the thank-you footer
  if (y - need < PAGE_BOTTOM) startContinuationPage();

  y -= 18;
  const top = y;
  text(LEFT, y, 'AMOUNT IN WORDS', { bold: true, size: 8, color: MUTED });
  let wy = y - 14;
  for (const wl of wordLines) {
    text(LEFT, wy, wl, { bold: true, size: 10 });
    wy -= 13;
  }
  wy -= 8;
  text(LEFT, wy, 'PAYMENT', { bold: true, size: 8, color: MUTED });
  wy -= 13;
  text(LEFT, wy, `Paid: Rs. ${t.paidTotal}`, { size: 9 });
  if (hasCredit) {
    wy -= 13;
    text(LEFT, wy, `On khata (credit): Rs. ${t.creditAmount}`, { size: 9 });
  }

  const LABEL_X = 360;
  let ty = top;
  for (const f of figures) {
    text(LABEL_X, ty, f.label, { size: 9 });
    text(RIGHT, ty, `Rs. ${f.val}`, { size: 9, align: 'right' });
    ty -= 14;
  }
  ty += 4;
  hline(ty, LABEL_X, RIGHT, 1.4, INK);
  ty -= 17;
  text(LABEL_X, ty, 'Grand Total:', { bold: true, size: 12 });
  text(RIGHT, ty, `Rs. ${t.total}`, { bold: true, size: 12, align: 'right' });
  ty -= 9;
  hline(ty, LABEL_X, RIGHT, 1.4, INK);
  ty -= 8;
  if (hasCredit) {
    ty -= 6;
    text(LABEL_X, ty, 'Balance on Khata:', { bold: true, size: 9 });
    text(RIGHT, ty, `Rs. ${t.creditAmount}`, { bold: true, size: 9, align: 'right' });
    ty -= 8;
  }

  y = Math.min(wy, ty) - 22;
  hline(y, LEFT, RIGHT, 0.7, LINE);
  text(CENTER, y - 16, 'Thank you for shopping with us. Visit again!', {
    bold: true,
    size: 10,
    align: 'center',
  });
  text(
    CENTER,
    y - 29,
    `This is a computer generated bill.${inv.type === 'GST' ? ' Subject to local jurisdiction.' : ''}`,
    { size: 8, color: MUTED, align: 'center' },
  );
  pages.push(ops);

  // ---- page numbers, now that the page count is known
  const count = pages.length;
  pages.forEach((p, i) => {
    p.push(
      textOp(CENTER, 30, `Page ${i + 1} of ${count}`, { size: 8, color: MUTED, align: 'center' }),
    );
  });

  // ---- assemble: catalog, pages, 2 fonts, info, then a page object and a content object per page
  const objects: string[] = [];
  const pageIds = pages.map((_, i) => 6 + 2 * i);
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${count} >>\nendobj\n`,
  );
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
  );
  objects.push(
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
  );
  objects.push(
    `5 0 obj\n<< /Title (${esc(clean(`Invoice ${inv.invoiceNumber}`))}) /Producer (Yapaaram) >>\nendobj\n`,
  );
  pages.forEach((p, i) => {
    const stream = p.join('\n');
    objects.push(
      `${6 + 2 * i} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /ProcSet [/PDF /Text] /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + 2 * i} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${7 + 2 * i} 0 obj\n<< /Length ${Buffer.byteLength(stream, 'ascii')} >>\nstream\n${stream}\nendstream\nendobj\n`,
    );
  });

  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(out, 'ascii'));
    out += obj;
  }
  const xrefStart = Buffer.byteLength(out, 'ascii');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    out += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(out, 'ascii');
}
