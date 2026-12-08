import {
  describeScan,
  gtinValid,
  hasPackDetails,
  parseLabelCode,
  parseLabelText,
  parseMonthYear,
  scanProblem,
} from './label-scan';

/** Appends the GS1 check digit to a GTIN body. */
function withCheck(body: string): string {
  let sum = 0;
  body
    .split('')
    .reverse()
    .forEach((c, i) => {
      sum += Number(c) * (i % 2 === 0 ? 3 : 1);
    });
  return body + String((10 - (sum % 10)) % 10);
}

const EAN13 = withCheck('890123456789'); // a 13-digit shop barcode
const GTIN14 = `0${EAN13}`;
const GS = '\u001d';

describe('gtinValid', () => {
  it('accepts a correct check digit and rejects a wrong one', () => {
    expect(gtinValid(EAN13)).toBe(true);
    expect(gtinValid(GTIN14)).toBe(true);
    expect(gtinValid(`${EAN13.slice(0, 12)}${(Number(EAN13[12]) + 1) % 10}`)).toBe(false);
    expect(gtinValid('12345')).toBe(false);
  });
});

describe('parseLabelCode - GS1', () => {
  it('reads a bracketed code (GTIN, expiry, batch)', () => {
    const r = parseLabelCode(`(01)${GTIN14}(17)270831(10)ab12c`);
    expect(r.source).toBe('gs1');
    expect(r.barcode).toBe(EAN13);
    expect(r.barcodes).toEqual([EAN13, GTIN14]);
    expect(r.batch).toBe('AB12C');
    expect(r.expiry).toBe('08/2027');
    expect(r.expiryIso).toBe('2027-08-31');
  });

  it('reads a raw code with fixed fields first and batch last', () => {
    const r = parseLabelCode(`01${GTIN14}17270831` + '10B2611');
    expect(r.batch).toBe('B2611');
    expect(r.expiry).toBe('08/2027');
  });

  it('splits a batch from the next field at the GS separator', () => {
    const r = parseLabelCode(`01${GTIN14}10LOT77${GS}17261100`);
    expect(r.batch).toBe('LOT77');
    // day 00 means the whole month: the expiry is the last day
    expect(r.expiry).toBe('11/2026');
    expect(r.expiryIso).toBe('2026-11-30');
  });

  it('keeps the production date as the made month', () => {
    const r = parseLabelCode(`(01)${GTIN14}(11)260300(17)280200(10)X1`);
    expect(r.made).toBe('03/2026');
    expect(r.expiryIso).toBe('2028-02-29');
  });

  it('ignores a symbology identifier prefix', () => {
    const r = parseLabelCode(`]d201${GTIN14}17270831`);
    expect(r.source).toBe('gs1');
    expect(r.expiry).toBe('08/2027');
  });

  it('does not take a plain EAN-13 for a GS1 code', () => {
    const r = parseLabelCode(EAN13);
    expect(r.source).toBe('plain');
    expect(r.barcode).toBe(EAN13);
    expect(hasPackDetails(r)).toBe(false);
  });

  it('rejects a GTIN with a bad check digit', () => {
    const bad = `${GTIN14.slice(0, 13)}${(Number(GTIN14[13]) + 1) % 10}`;
    expect(parseLabelCode(`(01)${bad}(10)A1`).source).toBe('plain');
  });

  it('rejects an impossible date', () => {
    const r = parseLabelCode(`(01)${GTIN14}(17)271331(10)A1`);
    expect(r.expiry).toBeNull();
    expect(r.batch).toBe('A1');
  });
});

describe('parseLabelCode - text', () => {
  it('reads a labelled text code', () => {
    const r = parseLabelCode('Batch No: AB12 Exp: 08/2027 Mfg: 09/2025 MRP: Rs. 45.5');
    expect(r.source).toBe('text');
    expect(r.barcode).toBeNull();
    expect(r.batch).toBe('AB12');
    expect(r.expiry).toBe('08/2027');
    expect(r.made).toBe('09/2025');
    expect(r.mrp).toBe('45.50');
  });

  it('reads B.No. with month names and 2-digit years', () => {
    const r = parseLabelText('B.No. K9921  EXP AUG-27  M.R.P. ₹120/-');
    expect(r?.batch).toBe('K9921');
    expect(r?.expiry).toBe('08/2027');
    expect(r?.mrp).toBe('120.00');
  });

  it('does not read Exp as a batch number', () => {
    const r = parseLabelText('Batch Exp 08/27');
    expect(r?.batch).toBeNull();
    expect(r?.expiry).toBe('08/2027');
  });

  it('returns null for text with no details', () => {
    expect(parseLabelText('Take two tablets daily')).toBeNull();
  });

  it('does not take a plain web link for a barcode', () => {
    const r = parseLabelCode('https://example.com/p?x=1');
    expect(r.source).toBe('link');
    expect(r.barcode).toBeNull();
    expect(scanProblem(r)).toMatch(/web link/);
  });
});

describe('parseLabelCode - GS1 Digital Link', () => {
  it('reads the product code, batch and expiry from the link', () => {
    const r = parseLabelCode(`https://id.example.com/01/${GTIN14}/10/AB12?17=270800`);
    expect(r.source).toBe('gs1');
    expect(r.barcode).toBe(EAN13);
    expect(r.batch).toBe('AB12');
    expect(r.expiry).toBe('08/2027');
  });
});

/** Codes decoded from real pack photos (Dec 2026). */
describe('real packs', () => {
  it('Rablet D strip (Lupin): Digital Link with product code and serial only', () => {
    const r = parseLabelCode('https://lupin.acgi.in/01/08901107041144/21/1111783xq');
    expect(r.source).toBe('gs1');
    expect(r.barcode).toBe('8901107041144');
    expect(hasPackDetails(r)).toBe(false);
    expect(scanProblem(r)).toBeNull();
  });

  it('Oro-CV box (Dr Reddy’s): EAN-13 barcode', () => {
    const r = parseLabelCode('8901148235106');
    expect(r.source).toBe('plain');
    expect(r.barcode).toBe('8901148235106');
  });

  it('Calpol strip (GSK): DataMatrix holds a product number only', () => {
    const r = parseLabelCode('62000000094384');
    expect(r.barcode).toBe('62000000094384');
    expect(hasPackDetails(r)).toBe(false);
  });

  it('anti-fake, leaflet and "ask us" QR codes fill nothing', () => {
    for (const url of [
      'https://abbott.psverify.com/21/NDS4SB34D',
      'https://www.drreddys.com/pi/OROCV-tab.pdf',
      'https://qrco.de/be8HYj',
    ]) {
      const r = parseLabelCode(url);
      expect(r.barcode).toBeNull();
      expect(hasPackDetails(r)).toBe(false);
      expect(scanProblem(r)).toMatch(/web link/);
    }
  });

  // printed text from the same packs (what the photo / OCR step will see later)
  it('reads the printed Calpol batch block', () => {
    const r = parseLabelText(
      'B.No. EA26296 MFD. Jul 26 Expiry Dt.Jun 28 MRP.Rs.14.35 FOR 15 TABS INCLUSIVE OF ALL TAXES',
    );
    expect(r).toMatchObject({ batch: 'EA26296', made: '07/2026', expiry: '06/2028', mrp: '14.35' });
  });

  it('reads the printed Abbott strip batch block', () => {
    const r = parseLabelText(
      'B.No. LIA26188 MFG. JUL.2026 EXP. JUN.2028 M.R.P. Rs. 24.84 PER 15 TABS. INCL. OF ALL TAXES',
    );
    expect(r).toMatchObject({
      batch: 'LIA26188',
      made: '07/2026',
      expiry: '06/2028',
      mrp: '24.84',
    });
  });
});

describe('parseMonthYear', () => {
  it('reads the common spellings', () => {
    expect(parseMonthYear('08/2027')).toEqual({ y: 2027, m: 8, d: null });
    expect(parseMonthYear('8-27')).toEqual({ y: 2027, m: 8, d: null });
    expect(parseMonthYear('15/08/2027')).toEqual({ y: 2027, m: 8, d: 15 });
    expect(parseMonthYear('Aug 2027')).toEqual({ y: 2027, m: 8, d: null });
    expect(parseMonthYear('13/2027')).toBeNull();
    expect(parseMonthYear('31/02/2027')).toBeNull();
  });
});

describe('describeScan', () => {
  it('lists what was found', () => {
    const r = parseLabelCode('Batch No: AB12 Exp: 08/2027');
    expect(describeScan(r)).toBe('batch AB12, expiry 08/2027');
  });
});
