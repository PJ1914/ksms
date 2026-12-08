import {
  isValidFactor,
  isValidPrice,
  packPrice,
  packPriceWarning,
  withPackPrice,
} from './pack-price';

describe('isValidFactor / isValidPrice', () => {
  it('accepts positive decimals only', () => {
    expect(isValidFactor('25')).toBe(true);
    expect(isValidFactor('0.5')).toBe(true);
    expect(isValidFactor('0')).toBe(false);
    expect(isValidFactor('')).toBe(false);
    expect(isValidFactor('1.1234567')).toBe(false);
    expect(isValidPrice('120.50')).toBe(true);
    expect(isValidPrice('120.505')).toBe(false);
    expect(isValidPrice('0')).toBe(false);
  });
});

describe('packPriceWarning', () => {
  it('warns when the pack sells below cost × units', () => {
    // 25 kg bag at ₹40/kg costs ₹1000
    expect(packPriceWarning('999.99', '25', '40')).toContain('1000.00');
    expect(packPriceWarning('1000', '25', '40')).toBeNull();
    expect(packPriceWarning('1200', '25', '40')).toBeNull();
  });

  it('stays exact with decimals (no float error)', () => {
    // 3 × 0.1 = 0.30 exactly
    expect(packPriceWarning('0.30', '3', '0.1')).toBeNull();
    expect(packPriceWarning('0.29', '3', '0.1')).not.toBeNull();
  });

  it('says nothing when cost is hidden or input is incomplete', () => {
    expect(packPriceWarning('10', '25', undefined)).toBeNull();
    expect(packPriceWarning('10', '25', null)).toBeNull();
    expect(packPriceWarning('', '25', '40')).toBeNull();
  });
});

describe('withPackPrice / packPrice', () => {
  const prices = [
    { unitId: 'kg', quantity: '1', price: '45.00', isActive: true },
    { unitId: 'bag', quantity: '1', price: '1100.00', isActive: true },
    { unitId: 'kg', quantity: '0.5', price: '23.00', isActive: true },
    { unitId: 'box', quantity: '1', price: '10.00', isActive: false },
  ];

  it('replaces one pack price and keeps the other active prices', () => {
    expect(withPackPrice(prices, 'bag', '1080')).toEqual([
      { unitId: 'kg', quantity: '1', price: '45.00' },
      { unitId: 'kg', quantity: '0.5', price: '23.00' },
      { unitId: 'bag', quantity: '1', price: '1080' },
    ]);
  });

  it('adds a price for a pack that had none', () => {
    expect(withPackPrice(prices, 'crate', '500')).toHaveLength(4);
  });

  it('reads the current pack price, ignoring inactive ones', () => {
    expect(packPrice(prices, 'bag')).toBe('1100.00');
    expect(packPrice(prices, 'box')).toBeNull();
  });
});
