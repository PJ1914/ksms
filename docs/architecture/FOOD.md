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
