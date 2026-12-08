import { parseLabelPhoto } from './label-scan';

/**
 * Text blocks recognised (by an OCR engine on a laptop, Dec 2026) in photos of real packs, in the
 * order and with the reading mistakes it produced. The phone's reader (ML Kit) makes similar ones.
 */
const CALPOL = [
  'Paracetamol IP5001',
  'Each uncoated tablet',
  '15 Tablets',
  'contains:',
  'Calpol 500',
  'Tablets500mg',
  'WARNING:Taking',
  'may be injurious to liver.',
  'Store at temperature',
  'Manufactu',
  'Mfg.Lic.No.',
  '2024 GSKor Hicensor',
  '25A/AD/258A',
  '62000000094384',
  'Care:Call1800222203',
  'AAACG4414B-22',
  'Regn.No.B0-03-000-06-',
  'Mumbai400030.',
  'Aurangabad-431148',
  'At:PIot No.D-5,M.1.D.C.',
  'Mfg.Lic.No.',
  'GSK',
  'B.NO-EA26296',
  'MFD.Ju1 26',
  'Expiry Dt.Jun 28',
  'MRP.RS.14.35',
  'TABS',
  'FOR',
  '15',
  'INCLUSIVE',
  'ALL',
  'OF',
  'TAXES',
  'M2',
];

const RABLET = [
  'RabletD',
  'Composition:',
  'Rabeprazole Sodium (Gastro-Resistant)',
  'LUPINLTD.',
  'Keep out of reach of children',
  '273920',
  '15Capsules',
  'Mfg.Lic.No.M7/2016',
  '10 Capsules',
  'Mfg.',
  'LNo.:M747/2016',
  '4mg',
  '30mg',
  '40mg',
  'BATCH NO',
  '口',
  'MFS.DATE',
  'UC01567',
  '05/2026',
  'EXPIRY',
  'DATE',
  'MRP',
  'RS.312.00FOR15',
  '10/2027',
  'TNOL.OF',
  'Mfg.Lic.No.:M/747/2016',
  'TAXES',
  'LUPIN LTD.',
  '26965',
  '269656',
];

const ABBOTT = [
  '15Tablets',
  'Calpol500',
  'Tablets500mg',
  'B.No.LIA26188 MFG.JUL.2026EXP.JUN.2028',
  'M.R.P.Rs.24.84PER15TABS.INCL.OFALLTAXES',
  'astRelease',
  'GSK',
];

const AZIZOOM = [
  'positlon:',
  '100m250',
  'filmc',
  'tablet',
  'NO.TGP-260566',
  'Mfg.Date:MAR.2026',
  'ExpiryDate:FEB.2029',
  'M.R.P74.78',
  'PER.6 TABS.L.O.A.1',
];

describe('parseLabelPhoto - real packs', () => {
  it('Calpol strip: labelled, with "Ju1" read for "Jul"', () => {
    expect(parseLabelPhoto(CALPOL)).toMatchObject({
      batch: 'EA26296',
      made: '07/2026',
      expiry: '06/2028',
      mrp: '14.35',
      source: 'photo',
    });
  });

  it('Rablet D strip: labels and values in separate blocks', () => {
    expect(parseLabelPhoto(RABLET)).toMatchObject({
      batch: 'UC01567',
      made: '05/2026',
      expiry: '10/2027',
      mrp: '312.00',
    });
  });

  it('Abbott strip: fields run together without spaces', () => {
    expect(parseLabelPhoto(ABBOTT)).toMatchObject({
      batch: 'LIA26188',
      made: '07/2026',
      expiry: '06/2028',
      mrp: '24.84',
      packSize: '15',
    });
  });

  it('Azizoom strip: the "B." of "B.No." was not read', () => {
    expect(parseLabelPhoto(AZIZOOM)).toMatchObject({
      batch: 'TGP-260566',
      made: '03/2026',
      expiry: '02/2029',
      mrp: '74.78',
      packSize: '6',
    });
  });

  it('carton side: values printed one row below their labels', () => {
    // the layout of the carton photo; the laptop engine could not read its dot-matrix print
    const r = parseLabelPhoto([
      'Batch No. :',
      'Mfg. Date :',
      'Expiry Date :',
      'Maximum Retail Price ₹ :',
      'per strip of 10 tablets',
      'Inclusive of all taxes',
      '65AEY032',
      '11/2025',
      '10/2027',
      '195.45',
    ]);
    expect(r).toMatchObject({
      batch: '65AEY032',
      made: '11/2025',
      expiry: '10/2027',
      mrp: '195.45',
      packSize: '10',
    });
  });

  it('Beplex strip, photo upside down: invents nothing', () => {
    const r = parseLabelPhoto([
      'EE',
      'BKo.A2603',
      'BNEA26099AF街',
      'VEMAY',
      'EXPIRYDATEAUG228MRP',
      'EXPEHYDATE:AUG.2',
      '25',
      'KRPRg.S',
      'ACL.OFLTAXESFON',
      'INCLOFALLTAXESFOA2OT',
      'FORTE',
    ]);
    expect(r?.expiry ?? null).toBeNull();
    expect(r?.made ?? null).toBeNull();
    expect(r?.mrp ?? null).toBeNull();
  });
});

describe('parseLabelPhoto - safety', () => {
  it('returns null when nothing is found', () => {
    expect(parseLabelPhoto(['Store below 25°C', 'Keep out of reach of children'])).toBeNull();
  });

  it('does not take a licence number as a date', () => {
    expect(parseLabelPhoto(['Mfg.Lic.No.:M/747/2016', 'Exp 08/2027'])).toMatchObject({
      expiry: '08/2027',
      made: null,
    });
  });

  it('does not take a date as the MRP', () => {
    const r = parseLabelPhoto(['MRP', '10/2027', 'Rs. 45.50']);
    expect(r?.mrp).toBe('45.50');
  });
});
