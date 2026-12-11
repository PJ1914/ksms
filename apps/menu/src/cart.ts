import Decimal from 'decimal.js';

export interface CartLine {
  productId: string;
  unitId: string;
  name: string;
  option: string;
  price: string; // decimal string, a preview only: the server sets the real price
  quantity: number;
  note: string;
}

export const MAX_OF_ONE = 50;
export const MAX_LINES = 30;

const same = (a: CartLine, b: Pick<CartLine, 'productId' | 'unitId' | 'note'>) =>
  a.productId === b.productId && a.unitId === b.unitId && a.note === b.note;

/** Adds one serving. The same dish, option and note joins the existing line. Returns the cart unchanged at a limit. */
export function addLine(cart: CartLine[], line: Omit<CartLine, 'quantity'>): CartLine[] {
  const hit = cart.find((l) => same(l, line));
  if (hit) return changeQuantity(cart, hit, 1);
  if (cart.length >= MAX_LINES) return cart;
  return [...cart, { ...line, quantity: 1 }];
}

/** Adds `by` (+1 / -1) to a line; at zero the line goes. Nothing goes above 50 of one dish and option. */
export function changeQuantity(cart: CartLine[], line: CartLine, by: number): CartLine[] {
  return cart.flatMap((l) => {
    if (l !== line) return [l];
    const total = cart
      .filter((x) => x.productId === l.productId && x.unitId === l.unitId)
      .reduce((s, x) => s + x.quantity, 0);
    const q = l.quantity + by;
    if (by > 0 && total >= MAX_OF_ONE) return [l];
    return q <= 0 ? [] : [{ ...l, quantity: q }];
  });
}

export const removeProduct = (cart: CartLine[], productId: string): CartLine[] =>
  cart.filter((l) => l.productId !== productId);

export const itemCount = (cart: CartLine[]): number => cart.reduce((s, l) => s + l.quantity, 0);

export const totalOf = (cart: CartLine[]): string =>
  cart.reduce((s, l) => s.plus(new Decimal(l.price).times(l.quantity)), new Decimal(0)).toFixed(2);

/** "₹140" for whole rupees, "₹140.50" otherwise. */
export function rupees(value: string): string {
  const d = new Decimal(value);
  return `₹${d.isInteger() ? d.toFixed(0) : d.toFixed(2)}`;
}

/** Sets the note of one line ("less spicy"), kept short. */
export const setNote = (cart: CartLine[], line: CartLine, note: string): CartLine[] =>
  cart.map((l) => (l === line ? { ...l, note: note.slice(0, 120) } : l));
