import { expiryFromTyped, stockText } from './stock-text';

const units = [
  { code: 'TAB', factorToBase: '1' },
  { code: 'STRIP', factorToBase: '10' },
];

describe('pharmacy stock text', () => {
  it('shows strips and loose tablets', () => {
    expect(stockText('34', 'TAB', units)).toBe('3 STRIP + 4 TAB');
    expect(stockText('30', 'TAB', units)).toBe('3 STRIP');
    expect(stockText('7', 'TAB', units)).toBe('7 TAB');
    expect(stockText('0', 'TAB', units)).toBe('0 TAB');
  });
  it('reads a typed expiry month', () => {
    expect(expiryFromTyped('7/27')).toBe('2027-07-31');
    expect(expiryFromTyped('07/2027')).toBe('2027-07-31');
    expect(expiryFromTyped('2028-02')).toBe('2028-02-29');
    expect(expiryFromTyped('13/27')).toBeNull();
    expect(expiryFromTyped('hello')).toBeNull();
  });
});
