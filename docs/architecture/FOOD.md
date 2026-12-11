# Food counter

Dishes made to order, sold from the normal billing screen. Decision: ADR-004. Plan and later stages: issues #38 to #44.

## What exists (F1)

| Part                                                                                                                                                                                                 | Where                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Shop type `FOOD`, roles Counter (food) and Kitchen (KOT); no fixed menu groups (a chaat stall, cafe or restaurant names its own)                                                                     | sign-up and admin "change shop type"       |
| `products.kind` (`STOCK` or `MENU_ITEM`), `is_veg`, `is_available`                                                                                                                                   | migration `20261212000000_food_menu_items` |
| `PATCH /products/:id/availability` (`menu.availability`)                                                                                                                                             | catalog module                             |
| `GET /products?kind=MENU_ITEM`                                                                                                                                                                       | catalog module                             |
| Menu list with Sold out switch, add a dish (with a New group box), ready-made menu templates on an empty menu (`src/food/menu.ts`: Chaat & pav bhaji stall, 24 dishes), sold out marked in Add items | app screens `menu`, `menu-item-new`        |

## Rules

- A dish never has stock. `InventoryService` throws `MENU_ITEM_NOT_STOCKED` for it, checkout skips it, returns do
  not restock it, and reconciliation checks 7 to 9 ignore it.
- A mixed bill (raw stock plus dish) moves only the raw stock.
- No GST: dishes are created untaxed and the shop's tax setting is left off.
- New permissions: `menu.availability`, `order.read`, `order.accept`, `order.cancel`, `order.collect`, `kot.read`,
  `kot.update`, `table.manage`. Only the first is used by F1; the rest are for #40 and #42.

## Not yet

Recipes and raw stock deduction (#43), orders, KOT and tables (#40, #42), customer website (#41), online payment (#44).

## Tests

`apps/api/test/integration/food.int-spec.ts` (roles, guards, sale, return, cancel, sold out, reconciliation, cross-shop)
and `apps/mobile/src/food/menu.spec.ts`.

## Recipes and raw stock (Food F5)

A menu item has a recipe: the raw stock one serving uses, **per option** (Wada Pav plate and single differ). Rows are
`menu_recipe_lines` (menu item, option unit, raw item, raw unit, quantity). Only confirmed quantities are stored.

- **Rules.** A recipe line must use a `STOCK` product of the same shop, never a menu item. Quantity is more than 0
  (also a database check). One raw item once per option. The raw unit must be one of that item's units; it is
  converted to the base unit at sale time (120 g against stock kept in g, or 0.12 kg against stock kept in g).
- **When stock goes down.** At checkout, in the same transaction as the bill. `SalesService.checkout` asks
  `RecipeService.deductions` for what each menu line uses (quantity × recipe) and sends it, together with the
  ordinary stock lines, in one `InventoryService.issueMany` call, so rows are locked in one product order.
- **Short stock never stops a sale.** Recipe deductions pass `allowNegative: true`, a narrow per-line path that
  exists for this case only. Ordinary stock lines still refuse to go below zero. If a raw item ends below zero the
  bill carries `rawStockWarnings`, and `GET /food/warnings` lists raw items below zero, shown on Home as "Potato went
  below zero. Did you enter today's purchase?".
- **No recipe, no deduction.** A dish without a recipe sells and takes nothing.
- **Movements.** Recipe movements are normal `SALE` movements with reference type `SALE_RECIPE` (the bill's id, the
  bill line's id), so Stock history shows them with the bill number (`billNumber` on each movement). History is never
  edited.
- **Cancel and return.** Cancelling a bill reverses its `SALE` and `SALE_RECIPE` movements with new movements
  (`SALE_CANCELLATION` / `SALE_RECIPE_CANCELLATION`). Returning dishes puts back their share of each raw item
  (`SALE_RECIPE_RETURN`), at the cost it left at.
- **Consistency checks.** Menu items have no stock of their own, so the sales reconciliation checks (stock out per
  bill line, saleable returns, cancelled bills) leave menu lines out.
- **Food cost and margin.** Per option: sum of (recipe quantity in base units × the raw item's average buying cost
  per base unit at this branch), with decimals only. Margin is price minus food cost. If a raw item has never been
  bought, the cost is marked incomplete.
- **Starter recipes** for the 24 items are rough guesses in `FOOD_STARTER_RECIPES` (constants). The recipe screen
  shows them as "Suggested recipe (Not confirmed)", matched by name to the shop's own raw items. Confirming saves
  only the ingredients the shop stocks and lists the rest. Nothing is deducted for a suggestion.

| Method and path             | Permission       | Does                                             |
| --------------------------- | ---------------- | ------------------------------------------------ |
| `GET /food/menu/:id/recipe` | `product.read`   | recipe, food cost, margin, suggestion per option |
| `PUT /food/menu/:id/recipe` | `product.manage` | replace the whole recipe                         |
| `GET /food/warnings`        | `stock.read`     | raw items below zero                             |
