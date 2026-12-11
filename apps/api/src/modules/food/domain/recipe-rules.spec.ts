import Decimal from 'decimal.js';
import {
  baseQuantityUsed,
  deductionsFor,
  foodCost,
  margin,
  type RecipeLine,
  type UnitFactors,
} from './recipe-rules';

const d = (v: string) => new Decimal(v);
// potato: base unit G; KG = 1000 g.  pav: base unit PCS.
const POTATO_G = 'g';
const POTATO_KG = 'kg';
const factors: Record<string, UnitFactors> = {
  potato: new Map([
    [POTATO_G, d('1')],
    [POTATO_KG, d('1000')],
  ]),
  pav: new Map([['pcs', d('1')]]),
  butter: new Map([['g', d('1')]]),
};
const factorsOf = (id: string) => factors[id]!;
const line = (rawProductId: string, rawUnitId: string, quantity: string): RecipeLine => ({
  rawProductId,
  rawUnitId,
  quantity: d(quantity),
});

const pavBhaji = [
  line('pav', 'pcs', '2'),
  line('potato', POTATO_G, '120'),
  line('butter', 'g', '10'),
];

describe('recipe deduction', () => {
  it('multiplies the recipe by the servings sold', () => {
    const out = deductionsFor(pavBhaji, factorsOf, d('3'));
    const by = Object.fromEntries(out.map((x) => [x.rawProductId, x.baseQuantity.toFixed(3)]));
    expect(by).toEqual({ pav: '6.000', potato: '360.000', butter: '30.000' });
  });

  it('converts units: a recipe in kg against stock kept in g', () => {
    expect(
      baseQuantityUsed(line('potato', POTATO_KG, '0.12'), factorsOf('potato'), d('2')).toFixed(3),
    ).toBe('240.000');
  });

  it('works to the paisa of a gram: no float drift', () => {
    expect(
      baseQuantityUsed(line('butter', 'g', '0.1'), factorsOf('butter'), d('3')).toFixed(3),
    ).toBe('0.300');
  });

  it('takes nothing for a dish with no recipe', () => {
    expect(deductionsFor([], factorsOf, d('5'))).toEqual([]);
  });

  it('refuses a unit the raw item does not have', () => {
    expect(() => baseQuantityUsed(line('pav', 'kg', '1'), factorsOf('pav'), d('1'))).toThrow();
  });
});

describe('food cost', () => {
  const avg = (m: Record<string, string>) => (id: string) => (m[id] ? d(m[id]) : null);

  it('adds quantity × average cost per base unit', () => {
    // pav 2 × 5.0000 + potato 120 g × 0.0300 + butter 10 g × 0.5000 = 10 + 3.6 + 5 = 18.60
    const r = foodCost(
      pavBhaji,
      factorsOf,
      avg({ pav: '5.0000', potato: '0.0300', butter: '0.5000' }),
    );
    expect(r).toEqual({ cost: '18.60', complete: true });
  });

  it('says so when a raw item has no cost yet', () => {
    const r = foodCost(pavBhaji, factorsOf, avg({ pav: '5.0000', potato: '0.0300' }));
    expect(r.cost).toBe('13.60');
    expect(r.complete).toBe(false);
  });

  it('has no complete cost without a recipe', () => {
    expect(foodCost([], factorsOf, avg({}))).toEqual({ cost: '0.00', complete: false });
  });

  it('computes margin as price minus cost', () => {
    expect(margin('60.00', '18.60')).toBe('41.40');
    expect(margin('20', '22.50')).toBe('-2.50');
  });
});
