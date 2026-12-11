import {
  daysUntil,
  dueLabel,
  farmersLabel,
  kindLabel,
  looksLikeAadhaar,
  posReceiptProblem,
  toxicityTone,
} from './rules';

describe('PoS receipt rules', () => {
  it('refuses an Aadhaar-shaped number in any common layout', () => {
    for (const v of ['123456789012', '1234 5678 9012', '1234-5678-9012'])
      expect(looksLikeAadhaar(v)).toBe(true);
    expect(posReceiptProblem('1234 5678 9012')).toMatch(/Aadhaar/);
  });

  it('accepts a normal receipt number and an empty box', () => {
    expect(posReceiptProblem('')).toBeNull();
    expect(posReceiptProblem('  ')).toBeNull();
    expect(posReceiptProblem('PS/2026/0042')).toBeNull();
    expect(posReceiptProblem('ps-42')).toBeNull();
  });

  it('refuses odd characters and bad lengths', () => {
    expect(posReceiptProblem('ab')).toMatch(/3 to 40/);
    expect(posReceiptProblem('PS 42!')).toMatch(/3 to 40/);
    expect(posReceiptProblem('x'.repeat(41))).toMatch(/3 to 40/);
  });
});

describe('due dates', () => {
  it('counts days', () => {
    expect(daysUntil('2026-10-31', '2026-10-31')).toBe(0);
    expect(daysUntil('2026-11-01', '2026-10-31')).toBe(1);
    expect(daysUntil('2026-10-25', '2026-10-31')).toBe(-6);
  });

  it('says it in words', () => {
    expect(dueLabel(null, '2026-10-31')).toBe('No due date');
    expect(dueLabel('2026-10-31', '2026-10-31')).toBe('Due today');
    expect(dueLabel('2026-11-01', '2026-10-31')).toBe('Due in 1 day');
    expect(dueLabel('2026-11-12', '2026-10-31')).toBe('Due in 12 days');
    expect(dueLabel('2026-10-30', '2026-10-31')).toBe('Overdue by 1 day');
    expect(dueLabel('2026-10-26', '2026-10-31')).toBe('Overdue by 5 days');
  });
});

describe('labels', () => {
  it('counts farmers', () => {
    expect(farmersLabel(1)).toBe('1 farmer');
    expect(farmersLabel(3)).toBe('3 farmers');
  });

  it('names kinds and toxicity colours', () => {
    expect(kindLabel('BIO_PESTICIDE')).toBe('Bio pesticide');
    expect(kindLabel('UNKNOWN')).toBe('UNKNOWN');
    expect(kindLabel(null)).toBe('');
    expect(toxicityTone('RED').tone).toBe('bad');
    expect(toxicityTone('YELLOW').tone).toBe('warn');
    expect(toxicityTone('GREEN').tone).toBe('good');
    expect(toxicityTone(null).text).toBe('');
  });
});
