import Decimal from 'decimal.js';
import { moneyString } from './decimal';

/**
 * Buying-price rules shared by the app and its tests (the server checks the same):
 * more than ₹0, and never above what the product sells for.
 */
export function buyingPriceProblem(cost: string, sellingPrice?: string | null): string | null {
  const c = cost.trim();
  if (!moneyString.safeParse(c).success) return 'Enter the buying price in rupees, like 8 or 8.50.';
  if (new Decimal(c).lte(0)) return 'The buying price must be more than ₹0.';
  const s = (sellingPrice ?? '').trim();
  if (s && moneyString.safeParse(s).success && new Decimal(c).gt(s))
    return `The buying price can't be more than the selling price (₹${new Decimal(s).toFixed(2)}).`;
  return null;
}

/** What the shop makes on one unit: amount and percent of the selling price, or null when not computable. */
export function marginOf(
  cost: string,
  sellingPrice?: string | null,
): { amount: string; percent: string } | null {
  const c = cost.trim();
  const s = (sellingPrice ?? '').trim();
  if (!moneyString.safeParse(c).success || !moneyString.safeParse(s).success) return null;
  const sell = new Decimal(s);
  if (sell.lte(0)) return null;
  const amount = sell.minus(c);
  return {
    amount: amount.toFixed(2),
    percent: amount.div(sell).mul(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1),
  };
}
