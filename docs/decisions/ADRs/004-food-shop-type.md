# ADR-004 — Food counter shop type, dishes as products of a different kind

- Status: Proposed (F1 built; waiting for owner approval)
- Deciders: product owner

## Context

A food counter (the first customer is a chaat stall) sells dishes made to order. A dish has a price and a sold-out
switch but no stock count. The raw ingredients (potato, pav, oil) are bought from suppliers and counted as today.
Customers will also order from a table QR code and the kitchen will see a KOT screen (issues #38 to #44).

## Decision

1. A new business type `FOOD`, switched per shop like `AGRI`.
2. **A dish is a row in `products` with `kind = 'MENU_ITEM'`** (default `STOCK`). Pricing, units, billing, sync,
   audit and reports keep working. Added columns: `kind`, `is_veg`, `is_available`.
3. **The stock engine refuses dishes** (`MENU_ITEM_NOT_STOCKED`). Checkout moves stock only for `STOCK` lines. A
   dish bill therefore never fails for lack of stock, and no stock movement exists for a dish.
4. Stock list, low-stock counts, dead-stock and missing-cost reports, and the three reconciliation checks that
   compare bills to stock movements all ignore dishes.
5. A sold-out dish is refused at billing (`ITEM_SOLD_OUT`). The switch needs `menu.availability`.
6. A dish cannot track batches or expiry (database check).
7. Two roles are created for a food shop: Counter (food) and Kitchen (KOT). The kitchen role holds only `kot.read`
   and `kot.update`.
8. No menu groups are created at sign-up: every food shop (chaat stall, cafe, restaurant) names its own, or starts
   from a ready-made menu template in the app.
9. A plate is a second sale unit (`PLATE`) with its own price, on top of the single portion.

## Consequences

- Cost of goods for a dish is 0 until recipes land (#43); profit reports will overstate until then.
- Kitchen phones need their own landing screen (#42) because they have no `product.read`.
- Menu photos have no upload path yet.
