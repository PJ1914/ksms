import {
  MENU_TEMPLATES,
  buildDishPayload,
  missingDishes,
  missingGroups,
  validateDish,
} from './menu';

const chaat = MENU_TEMPLATES[0]!;

describe('menu templates', () => {
  it('every template has dishes with valid prices and no repeats', () => {
    expect(chaat.dishes).toHaveLength(24);
    for (const t of MENU_TEMPLATES) {
      expect(new Set(t.dishes.map((d) => d.name.toLowerCase())).size).toBe(t.dishes.length);
    }
    for (const d of MENU_TEMPLATES.flatMap((t) => t.dishes)) {
      expect(validateDish({ name: d.name, isVeg: true, price: d.price })).toBeNull();
    }
  });
  it('only offers the dishes the shop is missing', () => {
    const left = missingDishes(chaat, ['wada pav', 'Sev Puri ']);
    expect(left).toHaveLength(22);
    expect(left.map((d) => d.name)).not.toContain('Wada Pav');
  });
  it('creates only the groups the shop does not have, once each, in menu order', () => {
    expect(missingGroups(chaat.dishes, [])).toEqual(['Puri', 'Chaat', 'Pav', 'Extras']);
    expect(missingGroups(chaat.dishes, ['chaat', 'Starters'])).toEqual(['Puri', 'Pav', 'Extras']);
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
