import { buyingPriceProblem, marginOf } from '@ksms/validation';
import { formatINR } from '@/utils/currency';

/**
 * Live feedback under a buying-price box: a red problem once something is typed, otherwise what the shop
 * makes on one unit ("You make ₹1.50 on each (15%)").
 */
export function buyingFeedback(
  cost: string,
  sellingPrice?: string | null,
  each = 'each',
): { error: string | null; hint: string } {
  if (!cost.trim()) return { error: null, hint: 'What you paid the wholesaler. Used for profit.' };
  const error = buyingPriceProblem(cost, sellingPrice);
  if (error) return { error, hint: '' };
  const m = marginOf(cost, sellingPrice);
  if (!m) return { error: null, hint: '' };
  return {
    error: null,
    hint:
      m.amount === '0.00'
        ? `No profit: buying and selling price are the same.`
        : `You make ${formatINR(m.amount)} on ${each} (${m.percent}%).`,
  };
}
