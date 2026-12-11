import QRCode from 'qrcode';

/** The dark squares of a QR code as rows of booleans. Pure: used for the screen and for the printable page. */
export function qrMatrix(text: string): boolean[][] {
  const code = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const n = code.modules.size;
  const data = code.modules.data;
  return Array.from({ length: n }, (_, y) =>
    Array.from({ length: n }, (_, x) => !!data[y * n + x]),
  );
}

/** An SVG of the code with the standard 4-square quiet zone, for the printable A6 page. */
export function qrSvg(text: string): string {
  const m = qrMatrix(text);
  const n = m.length;
  const q = 4;
  const size = n + q * 2;
  const rects = m
    .flatMap((row, y) =>
      row.map((on, x) => (on ? `<rect x="${x + q}" y="${y + q}" width="1" height="1"/>` : '')),
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><g fill="#000">${rects}</g></svg>`;
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

/** A6 page (105 × 148 mm): shop name, table, the code, "Scan to order". Opened in the print dialog or shared. */
export function qrPageHtml(shop: string, table: string, link: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(table)}</title><style>
@page { size: A6; margin: 0 }
body { margin: 0; width: 105mm; height: 148mm; display: flex; flex-direction: column; align-items: center; justify-content: center; font-family: system-ui, sans-serif; text-align: center }
h1 { font-size: 7mm; margin: 0 0 2mm } h2 { font-size: 10mm; margin: 0 0 4mm } p { font-size: 6mm; margin: 4mm 0 0; font-weight: 700 }
svg { width: 75mm; height: 75mm }
</style></head><body><h1>${esc(shop)}</h1><h2>${esc(table)}</h2>${qrSvg(link)}<p>Scan to order</p></body></html>`;
}
