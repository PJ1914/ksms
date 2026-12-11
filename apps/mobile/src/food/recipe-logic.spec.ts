import { confirmableLines, validQuantity, withOption, type Suggestion } from './recipe-logic';

const suggestion: Suggestion = {
  optionUnitId: 'pcs',
  confirmed: false,
  ingredients: [
    { raw: 'Pav', quantity: '2', unit: 'PCS', rawProductId: 'p1', rawUnitId: 'u1' },
    { raw: 'Butter', quantity: '10', unit: 'G', rawProductId: null, rawUnitId: null },
  ],
};

describe('recipe suggestions', () => {
  it('keeps only what the shop stocks, and names the rest', () => {
    expect(confirmableLines(suggestion)).toEqual({
      lines: [{ rawProductId: 'p1', unitId: 'u1', quantity: '2' }],
      missing: ['Butter'],
    });
  });

  it('never invents a line for an ingredient that is not in stock', () => {
    const none = { ...suggestion, ingredients: suggestion.ingredients.slice(1) };
    expect(confirmableLines(none).lines).toEqual([]);
  });
});

describe('withOption', () => {
  const options = [
    {
      unitId: 'plate',
      lines: [{ rawProductId: 'a', name: 'A', unitId: 'u', unitCode: 'PCS', quantity: '2.000' }],
    },
    { unitId: 'single', lines: [] },
  ];

  it('replaces one option and keeps the others', () => {
    const out = withOption(options, 'single', [{ rawProductId: 'a', unitId: 'u', quantity: '1' }]);
    expect(out).toEqual([
      { unitId: 'plate', lines: [{ rawProductId: 'a', unitId: 'u', quantity: '2.000' }] },
      { unitId: 'single', lines: [{ rawProductId: 'a', unitId: 'u', quantity: '1' }] },
    ]);
  });
});

describe('validQuantity', () => {
  it('accepts positive decimals only', () => {
    expect(validQuantity('120')).toBe(true);
    expect(validQuantity('0.5')).toBe(true);
    expect(validQuantity('0')).toBe(false);
    expect(validQuantity('0.0004')).toBe(false);
    expect(validQuantity('-1')).toBe(false);
    expect(validQuantity('')).toBe(false);
    expect(validQuantity('1e3')).toBe(false);
  });
});
