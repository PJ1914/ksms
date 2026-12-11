# ADR-003 — Agri shop type, reusing the pharmacy tables

- Status: Proposed (built; waiting for owner approval)
- Deciders: product owner

## Context

Fertilizer, seed and pesticide shops need licences on the bill, batches with a printed MRP, oldest-expiry-first
selling and inspector registers. The medical shop already has most of this.

## Decision

1. A new business type `AGRI` on the same application, switched per shop, product and branch.
2. **Licences reuse `branch_drug_licences`** with new `form` values. The table keeps its name, so no medical data
   moves.
3. **Batch MRP, free goods, FEFO and expiry reuse the medical engine** (`products.price_source = 'BATCH_MRP'`).
4. Agri-only data gets its own tables (`product_agri_details`, `crop_kits`, `crop_kit_items`,
   `pos_stock_checks`). Fields added to shared tables are nullable or defaulted.
5. The supplier's licence number reuses `suppliers.drug_licence_number`.
6. No connection to the government PoS. The shop types the receipt number; Aadhaar is never stored.

## Consequences

- Kirana and medical bills run the old path.
- Names containing "drug" now also hold agri data; rename later if it causes confusion.
- The agri module depends on the pharmacy module for shared reports.
