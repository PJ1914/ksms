import { FOOD_STARTER_CATEGORIES, FOOD_STARTER_MENU } from '@ksms/constants';

describe('starter menu', () => {
  it('has the 24 items from the owner board, each in a starter group', () => {
    expect(FOOD_STARTER_MENU).toHaveLength(24);
    for (const m of FOOD_STARTER_MENU) {
      expect(FOOD_STARTER_CATEGORIES).toContain(m.group);
    }
  });

  it('has unique names and money as decimal strings', () => {
    const names = FOOD_STARTER_MENU.map((m) => m.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    for (const m of FOOD_STARTER_MENU) {
      const prices = m.options ? m.options.map((o) => o.price) : [m.price];
      expect(prices.length).toBeGreaterThan(0);
      for (const p of prices) expect(p).toMatch(/^\d{1,11}(\.\d{1,2})?$/);
    }
  });

  it('gives an item a price or options, never both', () => {
    for (const m of FOOD_STARTER_MENU) expect(!!m.options).toBe(m.price === undefined);
  });

  it('prices Wada Pav at plate 60 and single 35', () => {
    const wada = FOOD_STARTER_MENU.find((m) => m.name === 'Wada Pav')!;
    expect(wada.options).toEqual([
      { unit: 'PLATE', price: '60' },
      { unit: 'SINGLE', price: '35' },
    ]);
  });
});
