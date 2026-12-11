import {
  KIND_RULES,
  checkPosReceipt,
  harvestDueDate,
  looksLikeAadhaar,
  needsFarmer,
  normaliseCrop,
  normaliseCrops,
  renderReminder,
  seasonOf,
  validSeasons,
} from './agri-rules';
import { AGRI_KINDS } from '@ksms/constants';

describe('KIND_RULES', () => {
  it('has a rule for every kind', () => {
    for (const k of AGRI_KINDS) expect(KIND_RULES[k]).toBeDefined();
  });

  it('pesticides, bio products and seeds track batch and expiry', () => {
    for (const k of ['PESTICIDE', 'BIO_PESTICIDE', 'BIO_FERTILIZER', 'SEED'] as const) {
      expect(KIND_RULES[k]).toMatchObject({ trackBatch: true, trackExpiry: true, batchMrp: true });
    }
  });

  it('chemical fertilizer tracks batch only; tools are not batch-priced', () => {
    expect(KIND_RULES.FERTILIZER).toMatchObject({ trackBatch: true, trackExpiry: false });
    expect(KIND_RULES.TOOL).toMatchObject({ trackBatch: false, batchMrp: false });
  });

  it('every batch-priced kind tracks batches (the stock engine needs a batch to price from)', () => {
    for (const k of AGRI_KINDS) {
      if (KIND_RULES[k].batchMrp) expect(KIND_RULES[k].trackBatch).toBe(true);
    }
  });
});

describe('needsFarmer', () => {
  it('asks for a farmer on subsidised fertilizer and pesticides only', () => {
    expect(needsFarmer({ kind: 'FERTILIZER', isSubsidised: true })).toBe(true);
    expect(needsFarmer({ kind: 'PESTICIDE', isSubsidised: false })).toBe(true);
    expect(needsFarmer({ kind: 'BIO_PESTICIDE', isSubsidised: false })).toBe(true);
    expect(needsFarmer({ kind: 'FERTILIZER', isSubsidised: false })).toBe(false);
    expect(needsFarmer({ kind: 'SEED', isSubsidised: false })).toBe(false);
  });
});

describe('crop names', () => {
  it('are stored in Title Case without duplicates', () => {
    expect(normaliseCrop('  paddy ')).toBe('Paddy');
    expect(normaliseCrop('GREEN  gram')).toBe('Green Gram');
    expect(normaliseCrop('sweet-corn')).toBe('Sweet-Corn');
    expect(normaliseCrops(['paddy', 'PADDY', ' cotton ', ''])).toEqual(['Paddy', 'Cotton']);
    expect(normaliseCrops(undefined)).toEqual([]);
  });
});

describe('Aadhaar guard and PoS receipt', () => {
  it('spots an Aadhaar-shaped number', () => {
    expect(looksLikeAadhaar('123456789012')).toBe(true);
    expect(looksLikeAadhaar('1234 5678 9012')).toBe(true);
    expect(looksLikeAadhaar('1234-5678-9012')).toBe(true);
    expect(looksLikeAadhaar('12345678901')).toBe(false);
    expect(looksLikeAadhaar('PS/2026/0042')).toBe(false);
  });

  it('refuses an Aadhaar number and never returns it', () => {
    const r = checkPosReceipt('1234 5678 9012');
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.code).toBe('AADHAAR_NOT_ALLOWED');
    expect(JSON.stringify(r)).not.toContain('9012');
  });

  it('accepts a normal receipt number in upper case, and empty as none', () => {
    expect(checkPosReceipt(' ps/2026/0042 ')).toEqual({ ok: true, value: 'PS/2026/0042' });
    expect(checkPosReceipt('')).toEqual({ ok: true, value: null });
    expect(checkPosReceipt(undefined)).toEqual({ ok: true, value: null });
  });

  it('refuses odd characters and too-short numbers', () => {
    expect(checkPosReceipt('ab').ok).toBe(false);
    expect(checkPosReceipt('PS 42 !!').ok).toBe(false);
    expect(checkPosReceipt('x'.repeat(41)).ok).toBe(false);
  });
});

describe('seasons and harvest due date', () => {
  it('finds the season of a date', () => {
    expect(seasonOf('2026-07-15')).toBe('KHARIF');
    expect(seasonOf('2026-10-31')).toBe('KHARIF');
    expect(seasonOf('2026-11-01')).toBe('RABI');
    expect(seasonOf('2027-02-10')).toBe('RABI');
    expect(seasonOf('2026-04-20')).toBeNull();
  });

  it('is the end of the current season', () => {
    expect(harvestDueDate('2026-07-15')).toBe('2026-10-31');
    expect(harvestDueDate('2026-10-31')).toBe('2026-10-31');
  });

  it('handles Rabi that runs across the new year', () => {
    expect(harvestDueDate('2026-11-05')).toBe('2027-03-31');
    expect(harvestDueDate('2026-12-31')).toBe('2027-03-31');
    expect(harvestDueDate('2027-01-10')).toBe('2027-03-31');
    expect(harvestDueDate('2027-03-31')).toBe('2027-03-31');
  });

  it('between seasons it is the end of the next season to start', () => {
    expect(harvestDueDate('2027-04-10')).toBe('2027-10-31');
    expect(harvestDueDate('2027-05-31')).toBe('2027-10-31');
  });

  it('follows changed season months, including a leap-year end', () => {
    const s = { kharif: { from: 7, to: 12 }, rabi: { from: 1, to: 2 } };
    expect(harvestDueDate('2028-01-20', s)).toBe('2028-02-29');
    expect(harvestDueDate('2027-08-01', s)).toBe('2027-12-31');
    expect(harvestDueDate('2027-03-15', s)).toBe('2027-12-31');
  });

  it('validates month numbers', () => {
    expect(validSeasons({ kharif: { from: 6, to: 10 }, rabi: { from: 11, to: 3 } })).toBe(true);
    expect(validSeasons({ kharif: { from: 0, to: 10 }, rabi: { from: 11, to: 3 } })).toBe(false);
    expect(validSeasons({ kharif: { from: 6, to: 13 }, rabi: { from: 11, to: 3 } })).toBe(false);
  });
});

describe('renderReminder', () => {
  it('fills the placeholders', () => {
    expect(
      renderReminder('Hi {name}: Rs. {amount} due {date} - {shop}', {
        name: 'Ravi',
        amount: '1200.00',
        date: '2026-10-31',
        shop: 'Sri Agro',
      }),
    ).toBe('Hi Ravi: Rs. 1200.00 due 2026-10-31 - Sri Agro');
  });

  it('uses the default text and "the harvest" when nothing is set', () => {
    const t = renderReminder(null, { name: 'Ravi', amount: '10.00', date: null, shop: 'Sri Agro' });
    expect(t).toContain('Ravi');
    expect(t).toContain('Rs. 10.00');
    expect(t).toContain('Sri Agro');
    expect(t).toContain('the harvest');
  });

  it('leaves unknown placeholders alone', () => {
    expect(
      renderReminder('{name} {other}', { name: 'A', amount: '1', date: null, shop: 'S' }),
    ).toBe('A {other}');
  });
});
