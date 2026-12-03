/**
 * Tiny dependency-free PDF writer for register and report tables (A4 landscape, Helvetica). Rows that do
 * not fit a page continue on the next one with the header repeated.
 */
export interface PdfColumn {
  title: string;
  width: number; // points
  align?: 'left' | 'right';
}

const clean = (s: string) =>
  s
    .replace(/₹/g, 'Rs. ')
    .replace(/[—–]/g, '-')
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');

const AVG = 0.5; // average glyph width in em, good enough to truncate cells

function fit(s: string, width: number, size: number): string {
  const max = Math.max(1, Math.floor(width / (size * AVG)));
  return s.length <= max ? s : s.slice(0, Math.max(1, max - 1)) + '.';
}

export function renderTablePdf(opts: {
  title: string;
  subtitle?: string;
  columns: PdfColumn[];
  rows: string[][];
  footer?: string;
}): Buffer {
  const W = 842;
  const H = 595;
  const M = 28;
  const size = 8;
  const rowH = 14;
  const pages: string[] = [];
  let ops: string[] = [];
  let y = 0;

  const text = (x: number, yy: number, s: string, bold = false, sz = size) =>
    ops.push(
      `BT /${bold ? 'F2' : 'F1'} ${sz} Tf ${x.toFixed(1)} ${yy.toFixed(1)} Td (${clean(s)}) Tj ET`,
    );

  const header = (first: boolean) => {
    y = H - M;
    text(M, y, opts.title, true, 14);
    y -= 16;
    if (opts.subtitle) {
      text(M, y, opts.subtitle, false, 9);
      y -= 14;
    }
    if (!first) y -= 2;
    let x = M;
    for (const c of opts.columns) {
      const label = fit(c.title, c.width - 4, size);
      text(c.align === 'right' ? x + c.width - 4 - label.length * size * AVG : x, y, label, true);
      x += c.width;
    }
    ops.push(`0.5 w ${M} ${(y - 4).toFixed(1)} m ${(W - M).toFixed(1)} ${(y - 4).toFixed(1)} l S`);
    y -= rowH;
  };

  const flush = () => {
    pages.push(ops.join('\n'));
    ops = [];
  };

  header(true);
  for (const row of opts.rows) {
    if (y < M + rowH) {
      flush();
      header(false);
    }
    let x = M;
    opts.columns.forEach((c, i) => {
      const cell = fit(row[i] ?? '', c.width - 4, size);
      text(c.align === 'right' ? x + c.width - 4 - cell.length * size * AVG : x, y, cell);
      x += c.width;
    });
    y -= rowH;
  }
  if (opts.footer) {
    if (y < M + rowH) {
      flush();
      header(false);
    }
    y -= 6;
    text(M, y, opts.footer, true);
  }
  flush();

  // ---- assemble: 1 catalog, 2 pages, 3 F1, 4 F2, then page+content pairs
  const objs: string[] = [];
  const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ');
  objs.push('<< /Type /Catalog /Pages 2 0 R >>');
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  pages.forEach((content, i) => {
    objs.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`,
    );
    objs.push(
      `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
    );
  });

  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
