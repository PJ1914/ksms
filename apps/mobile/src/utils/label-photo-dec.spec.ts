import {
  afterCodeScan,
  combineCodeAndLabel,
  mergeLabelReads,
  needsServerRead,
  parseLabelCode,
  parseLabelPhoto,
  parseLabelText,
} from './label-scan';

/**
 * Packs photographed in a shop (Dec 2026), written the way the phone's reader returns them: one
 * string per block, lines inside a block split by "\n", with the spacing dot-matrix print causes.
 */
describe('parseLabelPhoto - real packs, Dec 2026', () => {
  it('carton with dot-matrix print: joins a batch read with a gap ("6T 00126")', () => {
    const r = parseLabelPhoto([
      'M.R.P. Rs.',
      '(Incl. of all Taxes)',
      'RS.16.58\nB.NO.6T 00126\nMFD.APR.26\nEXP.MAR.28',
    ]);
    expect(r).toMatchObject({
      batch: '6T00126',
      mrp: '16.58',
      made: '04/2026',
      expiry: '03/2028',
    });
  });

  it('carton with labels in one column and values in a printed box (Reltsen)', () => {
    const r = parseLabelPhoto([
      'Mfg. Lic. No.: 11 22 2897',
      'Batch No. :\nMfg. Date :\nExp. Date :\nM.R.P.₹. :',
      'For 30 Tablets',
      'R26167711J\nOCT.2026\nMAR.2028\n360.00',
      '(Inclusive of all Taxes)',
    ]);
    expect(r).toMatchObject({
      batch: 'R26167711J',
      made: '10/2026',
      expiry: '03/2028',
      mrp: '360.00',
      packSize: '30',
    });
  });

  it('carton with Hindi labels between the English ones (Mankind)', () => {
    const r = parseLabelPhoto([
      'Mfg. Lic. No. S-MB/09/60',
      'Batch No. :\nबैच नं\nMfg. Date :\nउत्पादन तिथि\nExpiry Date :\nसमाप्ति तिथि\nM.R.P. ₹ :\nअधिकतम खुदरा मूल्य',
      'per strip of 10 Capsules',
      'COAFZ0003\n06/2025\n05/2027\n193.94',
    ]);
    expect(r).toMatchObject({
      batch: 'COAFZ0003',
      made: '06/2025',
      expiry: '05/2027',
      mrp: '193.94',
      packSize: '10',
    });
  });

  it('foil strip printed on one line: the batch stops at the MRP (Bonmin)', () => {
    const r = parseLabelPhoto([
      'B. No. BONA301 MR.PRs.305.00 FOR 10 TABS.',
      'MFG.DT.APR.2025 FOR 10 TABS.',
      'EXP.DT.MAR.2027 INCL. OF ALL TAXES',
    ]);
    expect(r).toMatchObject({
      batch: 'BONA301',
      mrp: '305.00',
      made: '04/2025',
      expiry: '03/2027',
      packSize: '10',
    });
  });

  it('foil strip where the rupee sign was misread (Benfer)', () => {
    const r = parseLabelPhoto([
      'B.No. BNB2501\nMFG.DT.JUN.2025\nEXPIRY DT.MAY 2027\nM.R.P.Z 119.00\nPER 10 TABS.I.A.T.',
    ]);
    expect(r).toMatchObject({
      batch: 'BNB2501',
      made: '06/2025',
      expiry: '05/2027',
      mrp: '119.00',
      packSize: '10',
    });
  });

  it('a text code with every field on one line still cuts the batch at the next label', () => {
    expect(parseLabelText('Batch: AB12 Exp: 08/2027 MRP 45.50')).toMatchObject({
      batch: 'AB12',
      expiry: '08/2027',
      mrp: '45.50',
    });
  });
});

describe('server fallback', () => {
  const phone = parseLabelPhoto(['B.NO.6T', 'EXP.MAR.28']);

  it('asks the server only when batch, expiry or MRP is missing', () => {
    expect(needsServerRead(null)).toBe(true);
    expect(needsServerRead(phone)).toBe(true);
    expect(needsServerRead(parseLabelPhoto(['B.No. AB12', 'Exp 08/2027', 'MRP Rs. 45.50']))).toBe(
      false,
    );
  });

  it("uses the server's reading where both read a field and keeps the phone's for the rest", () => {
    const r = mergeLabelReads(phone, { batch: '6t00126', mrp: '16.58', expiry: null });
    expect(r).toMatchObject({
      batch: '6T00126',
      mrp: '16.58',
      expiry: '03/2028',
      expiryIso: '2028-03-31',
      source: 'photo',
    });
  });

  it('ignores malformed server values', () => {
    const r = mergeLabelReads(null, {
      batch: 'not a batch!',
      expiry: '13/2027',
      mrp: '-5',
      made: 'yesterday',
      packSize: '0',
    });
    expect(r).toBeNull();
  });

  it('works when the phone read nothing', () => {
    expect(mergeLabelReads(null, { expiry: '05/2027', made: '06/2025' })).toMatchObject({
      expiry: '05/2027',
      expiryIso: '2027-05-31',
      made: '06/2025',
      batch: null,
    });
  });
});

// codes decoded from the owner's pack photos: none of them carries a batch or an expiry
describe('a pack code without batch and expiry', () => {
  it.each([
    '8904103316377', // Mankind DataMatrix
    '8904103308105', // Mankind DataMatrix
    '8901148235106', // Dr. Reddy's EAN-13
    '62000000094384', // DataMatrix
    'https://lupin.acgi.in/01/08901107041144/21/1111783xq', // product and serial only
  ])('%s asks for the printed label too', (raw) => {
    expect(afterCodeScan(parseLabelCode(raw))).toBe('label');
  });

  it.each(['https://qrco.de/bfN6ah', 'https://www.drreddys.com/pi/OROCV-tab.pdf'])(
    'ignores the web link %s',
    (raw) => {
      expect(afterCodeScan(parseLabelCode(raw))).toBe('ignore');
    },
  );

  it('needs nothing more from a code that has both', () => {
    expect(afterCodeScan(parseLabelCode('(01)08904103316377(17)270831(10)AB12'))).toBe('done');
  });

  it('keeps the barcode and takes the rest from the label', () => {
    const label = parseLabelPhoto(['B.No. 6T00126', 'EXP. 08/2027', 'MRP Rs. 120.00'])!;
    expect(combineCodeAndLabel(parseLabelCode('8904103316377'), label)).toMatchObject({
      barcode: '8904103316377',
      batch: '6T00126',
      expiry: '08/2027',
      mrp: '120.00',
      source: 'photo',
    });
  });
});
