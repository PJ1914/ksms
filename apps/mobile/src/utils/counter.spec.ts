import { goesStraightOnBill, isLoose } from './counter';

const item = (over: object = {}) => ({
  basePrice: '20.00',
  baseUnit: { code: 'PCS' },
  ...over,
});

describe('counter tap rules', () => {
  it('knows loose units', () => {
    expect(isLoose('KG')).toBe(true);
    expect(isLoose('PCS')).toBe(false);
  });

  it('adds a priced packet with one tap', () => {
    expect(goesStraightOnBill(item())).toBe(true);
    expect(goesStraightOnBill(item({ hasSalePacks: false }))).toBe(true);
  });

  it('asks first for loose goods, unpriced items and products sold in packs', () => {
    expect(goesStraightOnBill(item({ baseUnit: { code: 'KG' } }))).toBe(false);
    expect(goesStraightOnBill(item({ basePrice: null }))).toBe(false);
    expect(goesStraightOnBill(item({ hasSalePacks: true }))).toBe(false);
  });
});
