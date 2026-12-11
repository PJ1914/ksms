# ADR-004 — Food counter shop type with menu items

- Status: Proposed (built; waiting for owner approval)
- Deciders: product owner

## Context

A food counter (pani puri, chaat, pav bhaji) sells dishes cooked when ordered. You never have "10 Pav Bhaji in
stock", so the stock engine (which refuses to sell below zero) must not apply to them. Raw stock (potato, pav,
oil) is still bought and counted.

## Decision

1. A new business type `FOOD`, switched per shop like `AGRI`.
2. A product has a `kind`: `STOCK` (default, today's behaviour) or `MENU_ITEM`. New columns have defaults, so
   existing products are untouched. A database check allows only these two values.
3. `is_veg` (menu items only) and `is_available` (the sold-out switch). `status` keeps meaning active / removed.
4. Checkout skips the stock engine for `MENU_ITEM` lines: no stock check, no movement, zero cost snapshot. Sale
   returns give nothing back to stock for them. Cancelling a bill needs no change because it reverses recorded
   stock movements only. Food F5 (#43) adds raw-stock deduction in the same place.
5. Plate / single options are normal per-unit prices on two new global units, `PLATE` and `SINGLE`.
6. Seven permissions (`order.*`, `kot.*`, `table.manage`) and two roles, Counter (food) and Kitchen (KOT).
7. The menu API is a small `food` module over the catalog module. No new tables.

## Consequences

- Kirana, medical and agri bills run the old path.
- A menu item's base unit is PCS and its stock balance stays zero; reports that list stock may show it as zero.
- Sold-out is not yet enforced at billing. The ordering API (#40) will refuse sold-out items.
