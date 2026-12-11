import { qrMatrix, qrPageHtml, qrSvg } from './qr';

describe('qr', () => {
  const link = 'https://menu.example.com/m/AbCdEfGhIjKlMnOpQrStUv';

  it('makes a square matrix with the three finder squares', () => {
    const m = qrMatrix(link);
    expect(m.length).toBeGreaterThanOrEqual(21);
    expect(m.every((r) => r.length === m.length)).toBe(true);
    // top-left finder: a solid 7-wide top row and corner
    expect(m[0]!.slice(0, 7).every(Boolean)).toBe(true);
    expect(m[0]!.slice(m.length - 7).every(Boolean)).toBe(true);
    expect(m[m.length - 7]!.slice(0, 7).every(Boolean)).toBe(true);
  });

  it('is the same every time for the same link and differs for another', () => {
    expect(qrMatrix(link)).toEqual(qrMatrix(link));
    expect(qrMatrix(link)).not.toEqual(qrMatrix(`${link}x`));
  });

  it('draws an svg with a quiet zone', () => {
    const svg = qrSvg(link);
    const n = qrMatrix(link).length;
    expect(svg).toContain(`viewBox="0 0 ${n + 8} ${n + 8}"`);
    expect(svg.startsWith('<svg')).toBe(true);
  });

  it('puts the shop, the table and "Scan to order" on an A6 page, escaped', () => {
    const html = qrPageHtml('Ravi <b>&Co', 'Table 1', link);
    expect(html).toContain('size: A6');
    expect(html).toContain('Ravi &lt;b&gt;&amp;Co');
    expect(html).toContain('Scan to order');
    expect(html).not.toContain('<b>');
  });
});
