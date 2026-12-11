import { STARTER_MENU, buildDishPayload, missingStarterDishes, validateDish } from './menu';

describe('starter menu', () => {
  it('has 24 dishes with valid prices and no repeats', () => {
    expect(STARTER_MENU).toHaveLength(24);
    expect(new Set(STARTER_MENU.map((d) => d.name)).size).toBe(24);
    for (const d of STARTER_MENU) {
      expect(validateDish({ name: d.name, isVeg: true, price: d.price })).toBeNull();
    }
  });
  it('only offers the dishes the shop is missing', () => {
    const left = missingStarterDishes(['wada pav', 'Sev Puri ']);
    expect(left).toHaveLength(22);
    expect(left.map((d) => d.name)).not.toContain('Wada Pav');
  });
});

describe('dish form', () => {
  const base = { name: 'Wada Pav', isVeg: true, price: '35' };
  it('asks for a name and a real price', () => {
    expect(validateDish({ ...base, name: ' ' })).toMatch(/name/);
    expect(validateDish({ ...base, price: '0' })).toMatch(/price/);
    expect(validateDish({ ...base, price: '4e1' })).toMatch(/price/);
  });
  it('needs the pieces in a plate when a plate price is given', () => {
    expect(validateDish({ ...base, platePrice: '60' })).toMatch(/pieces/);
    expect(validateDish({ ...base, platePrice: '60', perPlate: '2' })).toBeNull();
  });
  it('builds a single price, and a plate price with its conversion', () => {
    expect(buildDishPayload(base, 'pcs', 'plate')).toEqual({
      name: 'Wada Pav',
      type: 'COUNT',
      baseUnitId: 'pcs',
      kind: 'MENU_ITEM',
      isVeg: true,
      prices: [{ unitId: 'pcs', quantity: '1', price: '35' }],
    });
    const p = buildDishPayload(
      { ...base, platePrice: '60', perPlate: '2', categoryId: 'c1' },
      'pcs',
      'plate',
    );
    expect(p.prices).toHaveLength(2);
    expect(p.conversions).toEqual([{ unitId: 'plate', factorToBase: '2', isSaleUnit: true }]);
    expect(p.categoryId).toBe('c1');
  });
});
