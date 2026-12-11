import {
  counterActions,
  countIn,
  inTab,
  itemLine,
  kitchenNext,
  mergeOrders,
  minutesAgo,
  nextSince,
  oldestFirst,
  unacknowledged,
  unseen,
  type StaffOrder,
} from './order-logic';

const order = (over: Partial<StaffOrder> = {}): StaffOrder => ({
  id: 'o1',
  orderNumber: 1,
  table: 'Table 1',
  state: 'AWAITING_ACCEPT',
  paymentState: 'UNPAID',
  payMode: 'COUNTER',
  total: '140.00',
  customerName: null,
  saleId: null,
  acceptedBy: null,
  items: [],
  createdAt: '2026-12-12T10:00:00.000Z',
  updatedAt: '2026-12-12T10:00:00.000Z',
  ...over,
});
const all = () => true;

describe('tabs', () => {
  it('puts each state under its tab', () => {
    expect(inTab(order(), 'NEW')).toBe(true);
    expect(inTab(order({ state: 'IN_KITCHEN' }), 'KITCHEN')).toBe(true);
    expect(inTab(order({ state: 'PREPARING' }), 'KITCHEN')).toBe(true);
    expect(inTab(order({ state: 'READY' }), 'READY')).toBe(true);
    expect(inTab(order({ state: 'SERVED' }), 'READY')).toBe(false);
  });

  it('lists an unpaid, accepted pay-at-counter order under Unpaid, but not a new or paid one', () => {
    expect(inTab(order({ state: 'READY' }), 'UNPAID')).toBe(true);
    expect(inTab(order({ state: 'SERVED' }), 'UNPAID')).toBe(true);
    expect(inTab(order(), 'UNPAID')).toBe(false);
    expect(inTab(order({ state: 'SERVED', paymentState: 'PAID' }), 'UNPAID')).toBe(false);
    expect(inTab(order({ state: 'IN_KITCHEN', payMode: 'ONLINE' }), 'UNPAID')).toBe(false);
  });

  it('counts per tab', () => {
    const list = [order(), order({ id: 'b' }), order({ id: 'c', state: 'READY' })];
    expect(countIn(list, 'NEW')).toBe(2);
    expect(countIn(list, 'READY')).toBe(1);
  });
});

describe('buttons', () => {
  it('shows Accept and Cancel on a new order', () => {
    expect(counterActions(order(), all)).toEqual(['ACCEPT', 'CANCEL']);
  });

  it('shows Served and Collect on a ready, unpaid order', () => {
    expect(counterActions(order({ state: 'READY' }), all)).toEqual(['SERVE', 'COLLECT', 'CANCEL']);
  });

  it('shows only Collect on a served, unpaid order and nothing on a paid, served one', () => {
    expect(counterActions(order({ state: 'SERVED' }), all)).toEqual(['COLLECT']);
    expect(counterActions(order({ state: 'SERVED', paymentState: 'PAID' }), all)).toEqual([]);
  });

  it('never offers Cancel on a paid order, or Collect on an online one', () => {
    expect(counterActions(order({ state: 'IN_KITCHEN', paymentState: 'PAID' }), all)).toEqual([]);
    expect(counterActions(order({ state: 'IN_KITCHEN', payMode: 'ONLINE' }), all)).toEqual([
      'CANCEL',
    ]);
  });

  it('follows the permissions', () => {
    const onlyAccept = (p: string) => p === 'order.accept';
    expect(counterActions(order(), onlyAccept)).toEqual(['ACCEPT']);
    expect(counterActions(order({ state: 'READY' }), () => false)).toEqual([]);
  });

  it('moves the kitchen one step at a time', () => {
    expect(kitchenNext('IN_KITCHEN')).toEqual({ to: 'PREPARING', label: 'Preparing' });
    expect(kitchenNext('PREPARING')).toEqual({ to: 'READY', label: 'Ready' });
    expect(kitchenNext('READY')).toBeNull();
  });
});

describe('time and order', () => {
  const now = Date.parse('2026-12-12T10:30:00.000Z');
  it('says how long ago', () => {
    expect(minutesAgo('2026-12-12T10:29:40.000Z', now)).toBe('just now');
    expect(minutesAgo('2026-12-12T10:26:00.000Z', now)).toBe('4 min');
    expect(minutesAgo('2026-12-12T09:25:00.000Z', now)).toBe('1 h 5 min');
    expect(minutesAgo('2026-12-12T09:30:00.000Z', now)).toBe('1 h');
    expect(minutesAgo('2026-12-12T10:45:00.000Z', now)).toBe('just now'); // clock behind: never negative
  });

  it('puts the oldest first, by number on a tie', () => {
    const a = order({ id: 'a', orderNumber: 3, createdAt: '2026-12-12T10:05:00.000Z' });
    const b = order({ id: 'b', orderNumber: 2, createdAt: '2026-12-12T10:01:00.000Z' });
    const c = order({ id: 'c', orderNumber: 1, createdAt: '2026-12-12T10:05:00.000Z' });
    expect(oldestFirst([a, b, c]).map((o) => o.id)).toEqual(['b', 'c', 'a']);
  });

  it('writes a kitchen line', () => {
    expect(itemLine({ name: 'Pav Bhaji', option: 'Plate', quantity: 2 })).toBe(
      '2 × Pav Bhaji (plate)',
    );
    expect(itemLine({ name: 'Dahi Puri', option: null, quantity: 1 })).toBe('1 × Dahi Puri');
  });
});

describe('refreshing', () => {
  it('keeps the newest copy, and drops cancelled and expired orders', () => {
    const old = order({ id: 'a', state: 'AWAITING_ACCEPT', updatedAt: '2026-12-12T10:00:00.000Z' });
    const fresh = order({ id: 'a', state: 'IN_KITCHEN', updatedAt: '2026-12-12T10:01:00.000Z' });
    const stale = order({
      id: 'a',
      state: 'AWAITING_ACCEPT',
      updatedAt: '2026-12-12T09:00:00.000Z',
    });
    expect(mergeOrders([old], [fresh])[0]!.state).toBe('IN_KITCHEN');
    expect(mergeOrders([fresh], [stale])[0]!.state).toBe('IN_KITCHEN');
    const gone = order({ id: 'a', state: 'CANCELLED', updatedAt: '2026-12-12T10:02:00.000Z' });
    expect(mergeOrders([fresh], [gone])).toEqual([]);
  });

  it('asks for changes after the latest one it has', () => {
    expect(nextSince([])).toBeNull();
    expect(
      nextSince([
        order({ updatedAt: '2026-12-12T10:00:00.000Z' }),
        order({ updatedAt: '2026-12-12T10:07:00.000Z' }),
      ]),
    ).toBe('2026-12-12T10:07:00.000Z');
  });

  it('keeps the alarm on until each new kitchen order is tapped', () => {
    const list = [order({ id: 'a', state: 'IN_KITCHEN' }), order({ id: 'b', state: 'PREPARING' })];
    expect(unacknowledged(list, new Set()).map((o) => o.id)).toEqual(['a']);
    expect(unacknowledged(list, new Set(['a']))).toEqual([]);
  });

  it('finds orders not seen before', () => {
    const list = [order({ id: 'a' }), order({ id: 'b' })];
    expect(unseen(list, new Set(['a'])).map((o) => o.id)).toEqual(['b']);
  });
});
