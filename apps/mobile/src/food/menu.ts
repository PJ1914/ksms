/** The Chat Bandar starter menu (Puri, Chaat, Pav, Extras) and the request that creates one dish. */

export interface StarterDish {
  name: string;
  group: 'Puri' | 'Chaat' | 'Pav' | 'Extras';
  /** Price of one portion, a decimal string. */
  price: string;
  /** A plate price, for dishes sold by the plate as well as singly (Wada Pav). */
  platePrice?: string;
  /** How many single portions are in a plate. */
  perPlate?: string;
}

export const STARTER_MENU: readonly StarterDish[] = [
  { name: 'Pani Puri (7 pcs)', group: 'Puri', price: '20.00' },
  { name: 'Dahi Puri', group: 'Puri', price: '40.00' },
  { name: 'Masala Puri', group: 'Puri', price: '40.00' },
  { name: 'Sev Puri', group: 'Puri', price: '40.00' },
  { name: 'Sweet Puri', group: 'Puri', price: '40.00' },
  { name: 'Bhel Puri', group: 'Puri', price: '40.00' },
  { name: 'Spl. Dahi Bhel Puri', group: 'Puri', price: '50.00' },
  { name: 'Aalu Chaat', group: 'Chaat', price: '40.00' },
  { name: 'Cutlet Chaat', group: 'Chaat', price: '40.00' },
  { name: 'Samosa Chaat', group: 'Chaat', price: '40.00' },
  { name: 'Dahi Papad', group: 'Chaat', price: '40.00' },
  { name: 'Papdi Chaat', group: 'Chaat', price: '40.00' },
  { name: 'Delhi Tikki', group: 'Chaat', price: '60.00' },
  { name: 'Spl. Butter Chaat', group: 'Chaat', price: '70.00' },
  { name: '1/2 Chaat', group: 'Chaat', price: '70.00' },
  { name: 'Wada Pav', group: 'Pav', price: '35.00', platePrice: '60.00', perPlate: '2' },
  { name: 'Pav Bhaji', group: 'Pav', price: '60.00' },
  { name: 'Butter Pav Bhaji', group: 'Pav', price: '70.00' },
  { name: 'Masala Pav Bhaji', group: 'Pav', price: '80.00' },
  { name: 'Cheese Pav Bhaji', group: 'Pav', price: '80.00' },
  { name: 'Paneer Pav Bhaji', group: 'Pav', price: '80.00' },
  { name: 'Extra Pav (2 pcs)', group: 'Extras', price: '30.00' },
  { name: 'Extra Bhaji', group: 'Extras', price: '30.00' },
  { name: 'Pani Puri (Take Away)', group: 'Extras', price: '40.00' },
];

export interface DishInput {
  name: string;
  categoryId?: string | null;
  isVeg: boolean | null;
  price: string;
  /** Leave empty when the dish is not sold by the plate. */
  platePrice?: string;
  perPlate?: string;
}

const MONEY = /^\d{1,7}(\.\d{1,2})?$/;
const COUNT = /^[1-9]\d{0,2}$/;

/** Says what is wrong with the form, or null when it can be saved. */
export function validateDish(d: DishInput): string | null {
  if (!d.name.trim()) return 'Enter the dish name.';
  if (!MONEY.test(d.price.trim()) || /^0+(\.0+)?$/.test(d.price.trim())) {
    return 'Enter the price, for example 40 or 40.50.';
  }
  const plate = d.platePrice?.trim() ?? '';
  if (plate) {
    if (!MONEY.test(plate) || /^0+(\.0+)?$/.test(plate)) return 'Enter the plate price.';
    if (!COUNT.test((d.perPlate ?? '').trim())) return 'Enter how many pieces are in a plate.';
  }
  return null;
}

/**
 * The request body for `POST /products`. A dish is sold as one portion (pieces); a plate is a second way to sell
 * it with its own price. Money stays a string, the server works out the totals.
 */
export function buildDishPayload(d: DishInput, pcsId: string, plateId: string | null) {
  const plate = d.platePrice?.trim() ?? '';
  const withPlate = plate !== '' && plateId !== null;
  return {
    name: d.name.trim(),
    type: 'COUNT' as const,
    baseUnitId: pcsId,
    kind: 'MENU_ITEM' as const,
    ...(d.isVeg === null ? {} : { isVeg: d.isVeg }),
    ...(d.categoryId ? { categoryId: d.categoryId } : {}),
    prices: [
      { unitId: pcsId, quantity: '1', price: d.price.trim() },
      ...(withPlate ? [{ unitId: plateId, quantity: '1', price: plate }] : []),
    ],
    ...(withPlate
      ? {
          conversions: [
            { unitId: plateId, factorToBase: (d.perPlate ?? '1').trim(), isSaleUnit: true },
          ],
        }
      : {}),
  };
}

/** Dishes of the starter menu that the shop does not have yet (compared by name, ignoring case). */
export function missingStarterDishes(existingNames: readonly string[]): StarterDish[] {
  const have = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  return STARTER_MENU.filter((d) => !have.has(d.name.toLowerCase()));
}
