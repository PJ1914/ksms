/** Loose goods (weighed or measured) need a quantity; packets and pieces are added one at a time. */
const LOOSE_UNITS = new Set(['kg', 'g', 'gm', 'l', 'ml', 'ltr', 'litre']);

export const isLoose = (unitCode: string) => LOOSE_UNITS.has(unitCode.toLowerCase());

/**
 * A priced packet sold only in its base unit goes on the bill with one tap. Loose goods, unpriced items and
 * products also sold in a pack (box, bag, crate) open the picker so the cashier chooses the unit and quantity.
 */
export const goesStraightOnBill = (item: {
  basePrice: string | null;
  baseUnit: { code: string };
  hasSalePacks?: boolean;
}) => !!item.basePrice && !isLoose(item.baseUnit.code) && !item.hasSalePacks;
