import {
  addLine,
  changeQuantity,
  itemCount,
  removeProduct,
  rupees,
  totalOf,
  type CartLine,
} from './cart';

const dish = (over: Partial<CartLine> = {}) => ({
  productId: 'p1',
  unitId: 'u1',
  name: 'Pav Bhaji',
  option: '',
  price: '60.00',
  note: '',
  ...over,
});

describe('cart', () => {
  it('adds the same dish, option and note to one line', () => {
    let c = addLine([], dish());
    c = addLine(c, dish());
    expect(c).toHaveLength(1);
    expect(c[0]!.quantity).toBe(2);
  });

  it('keeps different options and notes on separate lines', () => {
    let c = addLine([], dish({ unitId: 'plate', price: '60.00' }));
    c = addLine(c, dish({ unitId: 'single', price: '35.00' }));
    c = addLine(c, dish({ unitId: 'plate', note: 'less spicy' }));
    expect(c).toHaveLength(3);
  });

  it('totals as decimals without float drift', () => {
    let c = addLine([], dish({ price: '0.10' }));
    c = changeQuantity(c, c[0]!, 2);
    expect(totalOf(c)).toBe('0.30');
    const two = addLine(
      addLine([], dish({ price: '60.00' })),
      dish({ productId: 'p2', price: '40.00' }),
    );
    expect(totalOf(two)).toBe('100.00');
    expect(itemCount(two)).toBe(2);
  });

  it('removes a line at zero and never goes above 50 of one dish', () => {
    let c = addLine([], dish());
    c = changeQuantity(c, c[0]!, -1);
    expect(c).toEqual([]);
    c = addLine([], dish());
    for (let i = 0; i < 60; i++) c = changeQuantity(c, c[0]!, 1);
    expect(c[0]!.quantity).toBe(50);
  });

  it('counts 50 across note variants of one dish and option', () => {
    let c = addLine([], dish());
    c = changeQuantity(c, c[0]!, 29);
    c = addLine(c, dish({ note: 'extra sev' }));
    for (let i = 0; i < 40; i++)
      c = changeQuantity(
        c,
        c.find((l) => l.note)!,
        1,
      );
    expect(itemCount(c)).toBe(50);
  });

  it('stops at 30 lines', () => {
    let c: CartLine[] = [];
    for (let i = 0; i < 35; i++) c = addLine(c, dish({ productId: `p${i}` }));
    expect(c).toHaveLength(30);
  });

  it('drops a dish from the cart', () => {
    const c = addLine(addLine([], dish()), dish({ productId: 'p2' }));
    expect(removeProduct(c, 'p1').map((l) => l.productId)).toEqual(['p2']);
  });

  it('shows rupees', () => {
    expect(rupees('140.00')).toBe('₹140');
    expect(rupees('140.50')).toBe('₹140.50');
  });
});
