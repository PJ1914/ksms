import Decimal from 'decimal.js';

/** One recipe line as stored: the raw item, the unit it is measured in, and how much one serving uses. */
export interface RecipeLine {
  rawProductId: string;
  rawUnitId: string;
  quantity: Decimal;
}

/** How a raw item's units relate to its base unit: `factorToBase` of each unit id (the base unit is 1). */
export type UnitFactors = Map<string, Decimal>;

/** Quantity of a raw item used by `servings` servings, in the raw item's BASE unit. Decimal maths only. */
export function baseQuantityUsed(
  line: RecipeLine,
  factors: UnitFactors,
  servings: Decimal,
): Decimal {
  const factor = factors.get(line.rawUnitId);
  if (!factor) throw new Error('The recipe uses a unit the raw item does not have');
  return line.quantity.times(factor).times(servings).toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
}

export interface Deduction {
  rawProductId: string;
  baseQuantity: Decimal;
}

/** The raw stock one bill line takes out. A dish with no recipe takes nothing. */
export function deductionsFor(
  lines: readonly RecipeLine[],
  factorsOf: (rawProductId: string) => UnitFactors,
  servings: Decimal,
): Deduction[] {
  return lines
    .map((l) => ({
      rawProductId: l.rawProductId,
      baseQuantity: baseQuantityUsed(l, factorsOf(l.rawProductId), servings),
    }))
    .filter((d) => d.baseQuantity.gt(0));
}

/**
 * Cost of one serving: each raw item's quantity (in base units) times its average cost per base unit.
 * `averageCost` is per base unit (4 decimals). Returns money as a 2-decimal string, plus whether every raw item
 * had a cost (a raw item never bought has no cost yet, so the dish cost is only partly known).
 */
export function foodCost(
  lines: readonly RecipeLine[],
  factorsOf: (rawProductId: string) => UnitFactors,
  averageCost: (rawProductId: string) => Decimal | null,
): { cost: string; complete: boolean } {
  let total = new Decimal(0);
  let complete = true;
  for (const l of lines) {
    const avg = averageCost(l.rawProductId);
    if (avg === null || avg.lte(0)) {
      complete = false;
      continue;
    }
    total = total.plus(baseQuantityUsed(l, factorsOf(l.rawProductId), new Decimal(1)).times(avg));
  }
  return {
    cost: total.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
    complete: complete && lines.length > 0,
  };
}

/** price − cost, as a 2-decimal string. */
export const margin = (price: string, cost: string): string =>
  new Decimal(price).minus(cost).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
