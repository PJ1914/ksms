import Decimal from 'decimal.js';
import { expiryFromMonth, mrpPerBaseUnit, needsPrescription, proRataPrice } from './mrp';

describe('pharmacy MRP maths', () => {
  it('prices loose tablets pro-rata, rounded down', () => {
    const per = mrpPerBase('45.50', 10); // strip of 10 at 45.50
    expect(proRataPrice(per, 3).price.toFixed(2)).toBe('13.65');
    expect(proRataPrice(mrpPerBase('10', 3), 1).price.toFixed(2)).toBe('3.33'); // 3.333.. rounds DOWN
  });

  it('applies the default discount and never exceeds MRP', () => {
    const per = mrpPerBase('100', 10);
    const r = proRataPrice(per, 10, 10);
    expect(r.atMrp.toFixed(2)).toBe('100.00');
    expect(r.price.toFixed(2)).toBe('90.00');
  });

  it('property: price never above pro-rata MRP', () => {
    for (let i = 0; i < 500; i++) {
      const mrp = new Decimal(Math.floor(Math.random() * 100000) / 100 + 1);
      const factor = 1 + Math.floor(Math.random() * 30);
      const qty = new Decimal(1 + Math.floor(Math.random() * 60));
      const disc = Math.floor(Math.random() * 40);
      const per = mrpPerBaseUnit(mrp, factor);
      const { price, atMrp } = proRataPrice(per, qty, disc);
      expect(price.lte(atMrp)).toBe(true);
      expect(atMrp.lte(per.times(qty))).toBe(true);
    }
  });

  it('turns MM/YYYY into the last day of the month', () => {
    expect(expiryFromMonth('07/2027')).toBe('2027-07-31');
    expect(expiryFromMonth('2/2028')).toBe('2028-02-29');
    expect(expiryFromMonth('13/2027')).toBeNull();
    expect(expiryFromMonth('junk')).toBeNull();
  });

  it('knows which schedules need a prescription', () => {
    expect(needsPrescription('H1')).toBe(true);
    expect(needsPrescription('G')).toBe(false);
    expect(needsPrescription('NONE')).toBe(false);
  });
});

function mrpPerBase(mrp: string, factor: number) {
  return mrpPerBaseUnit(mrp, factor);
}
