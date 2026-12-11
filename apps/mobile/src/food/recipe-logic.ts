/** Pure helpers for the recipe screen (docs/architecture/FOOD.md). */

export interface RecipeLineView {
  rawProductId: string;
  name: string;
  unitId: string;
  unitCode: string;
  /** Decimal string. */
  quantity: string;
}

export interface Suggestion {
  optionUnitId: string;
  confirmed: boolean;
  ingredients: {
    raw: string;
    quantity: string;
    unit: string;
    rawProductId: string | null;
    rawUnitId: string | null;
  }[];
}

export interface PutOption {
  unitId: string;
  lines: { rawProductId: string; unitId: string; quantity: string }[];
}

/**
 * A suggestion becomes real lines only for the ingredients the shop actually stocks. The rest are listed back to
 * the owner ("Not in your stock yet") and left out: a guessed quantity is never saved against an item that is not
 * there.
 */
export function confirmableLines(s: Suggestion): {
  lines: PutOption['lines'];
  missing: string[];
} {
  const lines: PutOption['lines'] = [];
  const missing: string[] = [];
  for (const i of s.ingredients) {
    if (i.rawProductId && i.rawUnitId) {
      lines.push({ rawProductId: i.rawProductId, unitId: i.rawUnitId, quantity: i.quantity });
    } else {
      missing.push(i.raw);
    }
  }
  return { lines, missing };
}

/** The whole recipe as the API wants it: every option, with this option's lines replaced. */
export function withOption(
  options: { unitId: string; lines: RecipeLineView[] }[],
  unitId: string,
  lines: PutOption['lines'],
): PutOption[] {
  return options.map((o) =>
    o.unitId === unitId
      ? { unitId, lines }
      : {
          unitId: o.unitId,
          lines: o.lines.map((l) => ({
            rawProductId: l.rawProductId,
            unitId: l.unitId,
            quantity: l.quantity,
          })),
        },
  );
}

/** A positive decimal with up to 3 places, as the API accepts. */
export const validQuantity = (v: string): boolean =>
  /^\d{1,11}(\.\d{1,3})?$/.test(v) && Number(v) > 0;
