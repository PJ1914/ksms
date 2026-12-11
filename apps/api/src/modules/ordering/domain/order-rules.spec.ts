import Decimal from 'decimal.js';
import { hashToken, looksLikeToken, newTableToken, statusTokenFor } from './tokens';
import { OrderPlanError, planOrder, shopIsOpen, type MenuEntry } from './order-rules';

const menu = new Map<string, MenuEntry>([
  [
    'bhaji',
    {
      id: 'bhaji',
      name: 'Pav Bhaji',
      isVeg: true,
      isAvailable: true,
      options: [{ unitId: 'pcs', label: '', price: new Decimal('60') }],
    },
  ],
  [
    'wada',
    {
      id: 'wada',
      name: 'Wada Pav',
      isVeg: true,
      isAvailable: true,
      options: [
        { unitId: 'plate', label: 'Plate', price: new Decimal('60') },
        { unitId: 'single', label: 'Single', price: new Decimal('35') },
      ],
    },
  ],
  [
    'sev',
    {
      id: 'sev',
      name: 'Sev Puri',
      isVeg: true,
      isAvailable: false,
      options: [{ unitId: 'pcs', label: '', price: new Decimal('40') }],
    },
  ],
]);

const line = (productId: string, unitId: string, quantity: number) => ({
  productId,
  unitId,
  quantity,
});
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as OrderPlanError).code;
  }
  return null;
};

describe('planOrder', () => {
  it('prices from the menu and adds the lines', () => {
    const r = planOrder(menu, [line('wada', 'plate', 2), line('bhaji', 'pcs', 1)]);
    expect(r.total.toFixed(2)).toBe('180.00');
    expect(r.lines[0]).toMatchObject({
      name: 'Wada Pav',
      unitLabel: 'Plate',
      unitPrice: new Decimal(60),
    });
  });

  it('uses the option price, not any other', () => {
    expect(planOrder(menu, [line('wada', 'single', 3)]).total.toFixed(2)).toBe('105.00');
  });

  it('refuses a sold-out dish', () => {
    expect(code(() => planOrder(menu, [line('sev', 'pcs', 1)]))).toBe('SOLD_OUT');
  });

  it('treats an unknown dish, an unknown option and another shop dish alike', () => {
    expect(code(() => planOrder(menu, [line('nope', 'pcs', 1)]))).toBe('NOT_ON_MENU');
    expect(code(() => planOrder(menu, [line('wada', 'pcs', 1)]))).toBe('NOT_ON_MENU');
  });

  it('limits lines and quantity of one item, counting repeats', () => {
    expect(code(() => planOrder(menu, []))).toBe('EMPTY_ORDER');
    expect(
      code(() =>
        planOrder(
          menu,
          Array.from({ length: 31 }, () => line('bhaji', 'pcs', 1)),
        ),
      ),
    ).toBe('TOO_MANY_LINES');
    expect(code(() => planOrder(menu, [line('bhaji', 'pcs', 30), line('bhaji', 'pcs', 21)]))).toBe(
      'TOO_MANY_OF_ONE_ITEM',
    );
    expect(planOrder(menu, [line('bhaji', 'pcs', 50)]).total.toFixed(2)).toBe('3000.00');
  });

  it('keeps a trimmed, shortened note', () => {
    const r = planOrder(menu, [
      { ...line('bhaji', 'pcs', 1), note: `  less spicy ${'x'.repeat(200)}` },
    ]);
    expect(r.lines[0]!.note!.startsWith('less spicy')).toBe(true);
    expect(r.lines[0]!.note!.length).toBeLessThanOrEqual(120);
  });
});

describe('shopIsOpen', () => {
  it('is closed when switched off, expired or locked', () => {
    expect(shopIsOpen(true, 'ACTIVE')).toBe(true);
    expect(shopIsOpen(true, 'TRIAL')).toBe(true);
    expect(shopIsOpen(true, 'GRACE')).toBe(true);
    expect(shopIsOpen(false, 'ACTIVE')).toBe(false);
    expect(shopIsOpen(true, 'EXPIRED')).toBe(false);
    expect(shopIsOpen(true, 'LOCKED')).toBe(false);
  });
});

describe('tokens', () => {
  it('makes 128-bit random table tokens that look like tokens', () => {
    const a = newTableToken();
    expect(a).not.toBe(newTableToken());
    expect(Buffer.from(a, 'base64url')).toHaveLength(16);
    expect(looksLikeToken(a)).toBe(true);
    expect(looksLikeToken('x')).toBe(false);
    expect(looksLikeToken('../../etc/passwd-and-more-chars')).toBe(false);
  });

  it('hashes tokens, never storing them', () => {
    const t = newTableToken();
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(t)).not.toContain(t);
  });

  it('derives a stable, secret-dependent, order-specific status token', () => {
    const s = 'a'.repeat(32);
    expect(statusTokenFor(s, 'o1')).toBe(statusTokenFor(s, 'o1'));
    expect(statusTokenFor(s, 'o1')).not.toBe(statusTokenFor(s, 'o2'));
    expect(statusTokenFor(s, 'o1')).not.toBe(statusTokenFor('b'.repeat(32), 'o1'));
    expect(looksLikeToken(statusTokenFor(s, 'o1'))).toBe(true);
  });
});
