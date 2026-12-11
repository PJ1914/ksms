# Food counter

How a food shop works in the app (ADR-004). Part of the tracking issue #38; this page covers F1 (#39).

## Two kinds of product

| Kind              | Example              | Stock counted?                   | Priced by                       |
| ----------------- | -------------------- | -------------------------------- | ------------------------------- |
| `STOCK` (default) | potato, pav, oil     | yes, through Purchases and Stock | catalogue                       |
| `MENU_ITEM`       | Pani Puri, Pav Bhaji | never                            | price per serving or per option |

A menu item also has `is_veg` and `is_available` (the sold-out switch).

## Selling

`SalesService.checkout` finds the `MENU_ITEM` lines and sends only the other lines to
`InventoryService.issueMany`. Menu lines get a zero-cost placeholder, so the bill is built the same way. No GST
appears because the shop's tax setting is off by default.

## Options

Wada Pav is one product with two prices on two units: `PLATE` and `SINGLE`. Both convert to the base unit PCS at
factor 1, since no stock is counted.

## API

| Method and path                     | Permission       | Does                                                 |
| ----------------------------------- | ---------------- | ---------------------------------------------------- |
| `GET /food/menu`                    | `product.read`   | menu items, group, veg, options, sold-out state      |
| `POST /food/menu`                   | `product.manage` | add a menu item (price or options)                   |
| `POST /food/menu/import-starter`    | `product.manage` | add the 24 starter items; existing names are skipped |
| `PATCH /food/menu/:id/availability` | `product.manage` | sold out / available                                 |

Product responses and the sync feed carry `kind`, `isVeg` and `isAvailable`.

## Roles

- **Counter (food):** `order.*`, `table.manage`, `sale.create`, `sale.read`, product read, customer basics.
- **Kitchen (KOT):** `kot.read`, `kot.update` only. It gets 403 on sales, products and reports.

Both are created at sign-up for a FOOD shop, or when the admin panel switches a shop to FOOD. The starter groups
are Puri, Chaat, Pav and Extras.

## Not built yet

Orders, tables and QR codes (#40), recipes and raw-stock deduction (#43), the mobile screens (#42), photos.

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
