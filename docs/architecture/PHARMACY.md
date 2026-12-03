# Medical shop (pharmacy) support

One application. Medical behaviour switches on **per shop** (`organizations.settings.businessType = 'MEDICAL'`, set at
sign-up or by the platform admin), **per product** (`products.price_source = 'BATCH_MRP'`) and **per branch** (a drug
licence exists). Kirana shops are untouched: every new column is nullable or defaulted and kirana bills run the old path.

## Platform assignment (admin panel)

`POST /admin/v1/shops/:orgId/business-type` (ADMIN only, reason required, audited) moves a shop between KIRANA,
GENERAL_STORE, MEDICAL and OTHER. Switching to MEDICAL adds the Pharmacist role and starter categories. Nothing is
removed, so switching back loses nothing. The shop app reads `organization.businessType` from `/auth/me` and shows the
pharmacy screens.

## Data (migration `20261203000000_pharmacy`)

- `branch_drug_licences`, `branch_pharmacists`: printed on the bill and frozen in `Invoice.sellerSnapshot`.
- `product_drug_details` (salt, strength, schedule NONE/G/C/H/H1/X, manufacturer), `products.price_source`,
  `products.default_discount_percent`. A medicine always tracks batch and expiry.
- `inventory_batches.mrp / mrp_factor / manufactured_on`; `purchase_items.mrp / manufactured_on / free_quantity`;
  `suppliers.drug_licence_number`; `sale_items.batch_id` and batch, expiry, manufacturer, schedule snapshots.
- `prescribers`, `prescriptions`, `pharmacy_register_entries` (append-only, DB trigger), `pharmacy_register_counters`
  (gap-free serial per branch and register; the row lock lasts until the bill commits).
- Units TAB, CAP, STRIP, VIAL, AMPOULE, TUBE, SACHET, KIT; permissions `pharmacy.manage`, `pharmacy.dispense`,
  `pharmacy.schedule_x`, `pharmacy.register.read`.

## Rules

- **Price** of a medicine line = pro-rata batch MRP, rounded down to the paisa, less the product's default discount.
  A line drawing from several batches is priced at the lowest MRP per unit among them, so it is never above any MRP.
  A typed price above MRP is refused (`PRICE_ABOVE_MRP`).
- **Batch split:** a medicine line that would draw from batches with different MRPs becomes one bill line per batch
  (`sourceIndex` on the preview lines says which cart line they came from). When a batch boundary falls inside a
  pack, the line is priced at the lowest MRP instead.
- **Offline:** the phone keeps the medicine list (`GET /pharmacy/catalogue`) and searches it without a connection;
  billing still needs the server.
- **Free goods** enter the same batch at zero cost once the line is fully received; the payable is unchanged.
- **Same batch, different MRP** on receipt is refused (`BATCH_MRP_MISMATCH`).
- **Prescription** (`PRESCRIPTION_REQUIRED`) is needed for schedules C, H, H1 and X. The bill writes a prescription row,
  a prescription-register (RX) entry per line and an H1 or X register entry for those lines, in the bill's transaction.
  Cancel and return add `REVERSAL` entries; nothing is edited. Selling needs `pharmacy.dispense`; Schedule X also needs
  the shop setting `scheduleXEnabled` and `pharmacy.schedule_x`.
- Layer: Pharmacy sits beside Procurement/Sales (L4) and imports only Audit and Catalog; Sales imports it.

## Still to confirm with the pilot pharmacist

Licence form numbers and formats, register layout against the official gazette text, the usual default discount, and
the category list. Registers are provided as screens and PDF; the layout is a faithful table, not a statutory form.
