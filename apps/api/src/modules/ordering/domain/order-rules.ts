import Decimal from 'decimal.js';

export const ORDER_STATES = [
  'AWAITING_ACCEPT',
  'AWAITING_PAYMENT',
  'IN_KITCHEN',
  'PREPARING',
  'READY',
  'SERVED',
  'CANCELLED',
  'EXPIRED',
] as const;
export type OrderState = (typeof ORDER_STATES)[number];

export const MAX_LINES = 30;
export const MAX_OF_ONE_ITEM = 50;
export const MAX_ORDERS_PER_TABLE = 5;
export const TABLE_WINDOW_MS = 10 * 60_000;
export const PAY_NOW_WINDOW_MS = 15 * 60_000;

/** The kitchen moves an order forward one step at a time. */
export const KITCHEN_STEPS: Record<'PREPARING' | 'READY' | 'SERVED', OrderState> = {
  PREPARING: 'IN_KITCHEN',
  READY: 'PREPARING',
  SERVED: 'READY',
};

/** States from which the counter may still cancel (never after the food is served). */
export const CANCELLABLE: readonly OrderState[] = [
  'AWAITING_ACCEPT',
  'AWAITING_PAYMENT',
  'IN_KITCHEN',
  'PREPARING',
  'READY',
];

/** States in which a pay-at-counter order can be billed. */
export const PAYABLE: readonly OrderState[] = ['IN_KITCHEN', 'PREPARING', 'READY', 'SERVED'];

export interface MenuOption {
  unitId: string;
  label: string;
  price: Decimal;
}

export interface MenuEntry {
  id: string;
  name: string;
  isVeg: boolean | null;
  isAvailable: boolean;
  options: MenuOption[];
}

export interface RequestedLine {
  productId: string;
  unitId: string;
  quantity: number;
  note?: string;
}

export interface PlannedLine {
  productId: string;
  unitId: string;
  name: string;
  unitLabel: string | null;
  quantity: number;
  unitPrice: Decimal;
  lineTotal: Decimal;
  note: string | null;
}

export class OrderPlanError extends Error {
  constructor(
    readonly code:
      'EMPTY_ORDER' | 'TOO_MANY_LINES' | 'TOO_MANY_OF_ONE_ITEM' | 'NOT_ON_MENU' | 'SOLD_OUT',
    message: string,
    readonly productId?: string,
  ) {
    super(message);
  }
}

/**
 * Prices the cart from the shop's own menu. Nothing from the customer except which dish, which option and how many
 * is trusted. A dish that is not on THIS shop's menu (wrong shop, removed, not a menu item) is "not on the menu",
 * with no hint of what else exists.
 */
export function planOrder(
  menu: Map<string, MenuEntry>,
  lines: readonly RequestedLine[],
): { lines: PlannedLine[]; total: Decimal } {
  if (lines.length === 0) throw new OrderPlanError('EMPTY_ORDER', 'Add at least one item');
  if (lines.length > MAX_LINES)
    throw new OrderPlanError('TOO_MANY_LINES', `At most ${MAX_LINES} lines in one order`);

  const perItem = new Map<string, number>();
  const planned: PlannedLine[] = lines.map((l) => {
    const entry = menu.get(l.productId);
    const option = entry?.options.find((o) => o.unitId === l.unitId);
    if (!entry || !option) {
      throw new OrderPlanError('NOT_ON_MENU', 'This item is not on the menu', l.productId);
    }
    if (!entry.isAvailable) {
      throw new OrderPlanError('SOLD_OUT', `${entry.name} is sold out`, l.productId);
    }
    const key = `${l.productId}:${l.unitId}`;
    const sum = (perItem.get(key) ?? 0) + l.quantity;
    if (sum > MAX_OF_ONE_ITEM) {
      throw new OrderPlanError(
        'TOO_MANY_OF_ONE_ITEM',
        `At most ${MAX_OF_ONE_ITEM} of one item`,
        l.productId,
      );
    }
    perItem.set(key, sum);
    return {
      productId: entry.id,
      unitId: option.unitId,
      name: entry.name,
      unitLabel: option.label || null,
      quantity: l.quantity,
      unitPrice: option.price,
      lineTotal: option.price.times(l.quantity),
      note: l.note?.trim() ? l.note.trim().slice(0, 120) : null,
    };
  });
  const total = planned.reduce((s, l) => s.plus(l.lineTotal), new Decimal(0));
  return { lines: planned, total };
}

/** Whether the shop takes orders now: the owner's switch is on and the subscription is not EXPIRED or LOCKED. */
export const shopIsOpen = (switchOn: boolean, subscriptionState: string): boolean =>
  switchOn && subscriptionState !== 'EXPIRED' && subscriptionState !== 'LOCKED';
