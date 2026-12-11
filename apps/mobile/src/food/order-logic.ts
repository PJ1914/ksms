/** Pure rules for the food counter and kitchen screens (docs/architecture/ORDERING.md). No React, no network. */

export interface StaffOrder {
  id: string;
  orderNumber: number;
  table: string;
  state: string;
  paymentState: string;
  payMode: string;
  /** Decimal string. */
  total: string;
  customerName: string | null;
  saleId: string | null;
  acceptedBy: string | null;
  items: {
    name: string;
    option: string | null;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
    note: string | null;
  }[];
  createdAt: string;
  updatedAt: string;
}

/** What the kitchen gets: no prices, no customer details. */
export interface KitchenOrder {
  id: string;
  orderNumber: number;
  table: string;
  state: string;
  items: { name: string; option: string | null; quantity: number; note: string | null }[];
  createdAt: string;
  updatedAt: string;
}

export type CounterTab = 'NEW' | 'KITCHEN' | 'READY' | 'UNPAID';
export const COUNTER_TABS: { key: CounterTab; label: string }[] = [
  { key: 'NEW', label: 'New' },
  { key: 'KITCHEN', label: 'In kitchen' },
  { key: 'READY', label: 'Ready' },
  { key: 'UNPAID', label: 'Unpaid' },
];

const COOKING = ['IN_KITCHEN', 'PREPARING'];
const BILLABLE = ['IN_KITCHEN', 'PREPARING', 'READY', 'SERVED'];

/** Whether the order belongs under a tab. An order can be on more than one (a Ready order that is unpaid). */
export function inTab(o: StaffOrder, tab: CounterTab): boolean {
  switch (tab) {
    case 'NEW':
      return o.state === 'AWAITING_ACCEPT';
    case 'KITCHEN':
      return COOKING.includes(o.state);
    case 'READY':
      return o.state === 'READY';
    case 'UNPAID':
      return o.payMode === 'COUNTER' && o.paymentState === 'UNPAID' && BILLABLE.includes(o.state);
  }
}

export const countIn = (orders: StaffOrder[], tab: CounterTab): number =>
  orders.filter((o) => inTab(o, tab)).length;

/** Oldest first: the order that has waited longest is at the top. Ties keep the order number. */
export const oldestFirst = <T extends { createdAt: string; orderNumber: number }>(
  orders: T[],
): T[] =>
  [...orders].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.orderNumber - b.orderNumber,
  );

/** "just now", "4 min", "1 h 5 min". Never negative, even if the phone's clock is a little behind. */
export function minutesAgo(iso: string, now: number = Date.now()): string {
  const mins = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export type CounterAction = 'ACCEPT' | 'CANCEL' | 'SERVE' | 'COLLECT';

/** Which buttons an order card shows, from its state and what the user is allowed to do. */
export function counterActions(
  o: StaffOrder,
  can: (permission: string) => boolean,
): CounterAction[] {
  const out: CounterAction[] = [];
  if (o.state === 'AWAITING_ACCEPT' && can('order.accept')) out.push('ACCEPT');
  if (o.state === 'READY' && can('order.collect')) out.push('SERVE');
  if (
    o.payMode === 'COUNTER' &&
    o.paymentState === 'UNPAID' &&
    BILLABLE.includes(o.state) &&
    can('order.collect')
  ) {
    out.push('COLLECT');
  }
  const cancellable = ['AWAITING_ACCEPT', 'AWAITING_PAYMENT', 'IN_KITCHEN', 'PREPARING', 'READY'];
  if (cancellable.includes(o.state) && o.paymentState === 'UNPAID' && can('order.cancel')) {
    out.push('CANCEL');
  }
  return out;
}

/** The kitchen moves an order forward one step: Preparing, then Ready. Null when there is nothing to press. */
export function kitchenNext(state: string): { to: 'PREPARING' | 'READY'; label: string } | null {
  if (state === 'IN_KITCHEN') return { to: 'PREPARING', label: 'Preparing' };
  if (state === 'PREPARING') return { to: 'READY', label: 'Ready' };
  return null;
}

/** Keeps the newest copy of each order. Cancelled and expired ones stay out of the lists. */
export function mergeOrders<T extends { id: string; state: string; updatedAt: string }>(
  current: T[],
  incoming: T[],
): T[] {
  const byId = new Map(current.map((o) => [o.id, o]));
  for (const o of incoming) {
    const have = byId.get(o.id);
    if (!have || Date.parse(o.updatedAt) >= Date.parse(have.updatedAt)) byId.set(o.id, o);
  }
  return [...byId.values()].filter((o) => o.state !== 'CANCELLED' && o.state !== 'EXPIRED');
}

/** The `since` for the next refresh: the latest change seen so far (null = ask for everything). */
export function nextSince(orders: { updatedAt: string }[]): string | null {
  let best: string | null = null;
  for (const o of orders)
    if (best === null || Date.parse(o.updatedAt) > Date.parse(best)) best = o.updatedAt;
  return best;
}

/** Orders the kitchen has not tapped yet: the alarm keeps sounding while this is not empty. */
export const unacknowledged = <T extends { id: string; state: string }>(
  orders: T[],
  acknowledged: ReadonlySet<string>,
): T[] => orders.filter((o) => o.state === 'IN_KITCHEN' && !acknowledged.has(o.id));

/** Ids in `orders` the screen has not seen before (to beep once for each new pay-at-counter order). */
export const unseen = <T extends { id: string }>(orders: T[], seen: ReadonlySet<string>): T[] =>
  orders.filter((o) => !seen.has(o.id));

/** "2 × Pav Bhaji (plate)" for the big kitchen text. */
export const itemLine = (i: { name: string; option: string | null; quantity: number }): string =>
  `${i.quantity} × ${i.name}${i.option ? ` (${i.option.toLowerCase()})` : ''}`;
