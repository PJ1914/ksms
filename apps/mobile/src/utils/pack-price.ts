import Decimal from 'decimal.js';

/**
 * Pack-size helpers (box, bag, crate). Quantities and money stay decimal strings; the server recalculates
 * everything, these only drive the form. Pure, so they are unit tested.
 */

const FACTOR = /^\d{1,9}(\.\d{1,6})?$/;
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

/** How many base units one pack holds: a positive decimal. */
export function isValidFactor(value: string): boolean {
  return FACTOR.test(value) && new Decimal(value).gt(0);
}

/** A pack's selling price: a positive amount with at most 2 decimals. */
export function isValidPrice(value: string): boolean {
  return MONEY.test(value) && new Decimal(value).gt(0);
}

/**
 * Warns when a pack sells for less than it costs: price < cost of one base unit × units in the pack.
 * Returns null when the price is fine or when cost is unknown (roles that can't see cost get no warning).
 */
export function packPriceWarning(
  price: string,
  factorToBase: string,
  unitCost: string | null | undefined,
): string | null {
  if (!unitCost || !isValidPrice(price) || !isValidFactor(factorToBase)) return null;
  const cost = new Decimal(unitCost).mul(factorToBase).toDecimalPlaces(2);
  if (new Decimal(price).gte(cost)) return null;
  return `Below buying cost: this pack costs about ₹${cost.toFixed(2)}`;
}

export interface PriceRow {
  unitId: string;
  quantity: string;
  price: string;
  isActive?: boolean;
}

/**
 * The full price list to PUT after setting one pack's price: keeps every other active price as it is and sets
 * (or replaces) the price of one pack. The endpoint replaces the list, so nothing may be dropped here.
 */
export function withPackPrice(
  prices: readonly PriceRow[],
  unitId: string,
  price: string,
): { unitId: string; quantity: string; price: string }[] {
  const others = prices
    .filter((p) => p.isActive !== false && !(p.unitId === unitId && new Decimal(p.quantity).eq(1)))
    .map((p) => ({ unitId: p.unitId, quantity: p.quantity, price: p.price }));
  return [...others, { unitId, quantity: '1', price }];
}

/** The current price of one pack (quantity 1), if set. */
export function packPrice(prices: readonly PriceRow[], unitId: string): string | null {
  const p = prices.find(
    (x) => x.isActive !== false && x.unitId === unitId && new Decimal(x.quantity).eq(1),
  );
  return p ? p.price : null;
}
