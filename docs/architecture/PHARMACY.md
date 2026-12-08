# Medical shop (pharmacy): what is built

This file has two parts. **Part 1 (this part)** is what is implemented today. **Part 2** ("Medical shop (pharmacy)
specification", further down) is the original plan and the legal research behind it.

One application. Medical behaviour switches on **per shop** (`organizations.settings.businessType = 'MEDICAL'`, set at
sign-up or by the platform admin), **per product** (`products.price_source = 'BATCH_MRP'`) and **per branch** (a drug
licence exists). Kirana shops are untouched: every new column is nullable or defaulted and kirana bills run the old path.

## Shared medicine catalogue

Picking a medicine from the shared list (brand, salt, strength, company, form, pack; never prices) is described in
`MEDICINE_CATALOGUE.md` and ADR-002. A pick is copied into the shop through `POST /pharmacy/medicines` or
`/pharmacy/medicines/import`; schedules are suggestions the shop must confirm.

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
- **Insights:** `GET /pharmacy/insights?days=7|14|30|90` returns one call of chart data (a point per day, top
  medicines, payment mix, prescription versus OTC, expiry bands); the app draws it with plain views.
- **Look:** a medical shop's whole app uses the light-blue palette. Colours are fixed when the app starts, so after
  the first sign-in (or when the admin moves a shop to another platform) the app restarts once.
  The admin console is one panel for every shop and keeps its own look.
- Layer: Pharmacy sits beside Procurement/Sales (L4) and imports only Audit and Catalog; Sales imports it.

## Still to confirm with the pilot pharmacist

Licence form numbers and formats, register layout against the official gazette text, the usual default discount, and
the category list. Registers are provided as screens and PDF; the layout is a faithful table, not a statutory form.

---

# Part 2: Medical shop (pharmacy) — specification

This section records the original proposal. See the implementation notes above for current behavior.
Written 2026-12-03 from the current code (commit after `06fce2a`) and the sources listed in §12.

This document is the single plan for selling Yapaaram to retail chemists. It says what the law asks of a medical
shop, what the app already does, what changes, exactly where each change plugs into the existing kirana code, and
the phases in which it is built. Every design choice below is final; the inputs still needed from the pilot
pharmacist (§11) are content (names, labels, their usual reports), not design.

---

## 1. Scope

**In scope:** retail chemists in India holding a retail drug licence (Form 20 / Form 21), selling allopathic
medicines, OTC goods and general items from one or more branches.

**Out of scope (not planned):** wholesale distributors (Form 20-B/21-B) as a separate product, compounding /
made-up medicines, hospital pharmacy indents, online pharmacy / home delivery, e-prescriptions from third parties,
insurance claims, NDPS Form 3D/3E/3H returns, veterinary-only stores. They can be added later without changing this
design.

**Kirana and other shops are unaffected.** Every new behaviour switches on per product (a product with drug
details and batch-MRP pricing, §5.2) or per branch (a branch with a drug licence, §5.1). A kirana shop has neither,
so its billing, stock, purchases and reports run exactly the same code paths as today and all existing tests stay
unchanged.

---

## 2. What the law asks (research summary)

Sources are the Drugs and Cosmetics Rules, 1945 (Rule 65, read from a consolidated copy), DPCO 2013 guidance and
GST notifications; see §12. These are the requirements the software must make easy. Physical duties (storage under
lock, signboards, stamping the paper prescription) stay with the shop.

| #   | Requirement                                                                                                                                                                                                                                                                                  | Source                                   |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| L1  | Every retail cash/credit memo shows the dealer's **name, address and sale licence number**, a **serial number**, and the **name and quantity** of each drug. Copies are kept.                                                                                                                | Rule 65(4)(3)                            |
| L2  | A supply **on prescription** is recorded at the time of supply with: serial no., date, **prescriber name and address**, **patient name and address**, drug and quantity, and for Schedule **C, H, H1** drugs the **manufacturer, batch number and expiry**; plus the pharmacist's signature. | Rule 65(3)(1)(a)–(g)                     |
| L3  | Instead of a separate prescription register, the shop may keep a serially numbered **cash/credit memo book** carrying the same particulars (for drugs supplied in original containers).                                                                                                      | Rule 65(3)(1) proviso, 65(3)(2)          |
| L4  | **Schedule H1** supplies go in a **separate register** at the time of supply: prescriber name and address, patient name, drug name, quantity. Kept **3 years**, open for inspection.                                                                                                         | Rule 65(3)(1)(h)                         |
| L5  | **Schedule H, H1, X** drugs are sold only against a valid prescription (written, signed, dated, with patient name/address and total amount/dose). No substitution of the prescribed preparation. Not dispensed more often than the prescriber allows.                                        | Rule 65(9)(a), 65(10), 65(11), 65(11-A)  |
| L6  | **Schedule X**: separate bound register, page per drug, with receipts (supplier, licence no.) and supplies (patient, prescription ref, bill no., batch, manufacturer); duplicate prescription kept 2 years; stored under lock.                                                               | Rule 65(9), 65(12), 65(21)               |
| L7  | Prescription sales are made by or under the personal supervision of a **registered pharmacist**. Loose (repacked) supply only where a registered pharmacist is employed.                                                                                                                     | Rule 65(2), 65(19)                       |
| L8  | **Purchase records**: date, seller's name, address and **licence number**, drug, quantity, **batch**, manufacturer.                                                                                                                                                                          | Rule 65(4)(4)                            |
| L9  | **Expired drugs** are not sold or stocked for sale; stock awaiting return is kept apart and marked "Not for sale".                                                                                                                                                                           | Rule 65(17)                              |
| L10 | General registers are kept **2 years** from the last entry (H1: 3 years) and produced to an Inspector on demand.                                                                                                                                                                             | Rule 65(6), 65(7)                        |
| L11 | No formulation is sold above the **MRP** printed on the pack; a **loose quantity** must not exceed the **pro-rata** share of the printed price.                                                                                                                                              | DPCO 2013 (NPPA FAQ)                     |
| L12 | GST on most finished medicines (HSN 3004) is **5%** since 22-09-2025; a notified list of life-saving drugs is **nil**. Rates are per product and can change.                                                                                                                                 | GST notifications 9/2025, 10/2025 (Rate) |

**Design consequence:** one set of data captured at billing satisfies L1–L4 together. The bill carries every
particular of L2 (so the memo-book route of L3 is met) **and** the same rows feed the printable prescription
register and the H1 register (so the register route is met too). Whatever route a shop declared to its licensing
authority, the app covers it without a change.

---

## 3. What the existing system already gives us

Read from the code, not assumed:

| Need                                         | Already in the code                                                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Batch and expiry stock                       | `inventory_batches` (batch no., expiry, qty, cost, status); `Product.trackBatch/trackExpiry` (`inventory.prisma`, `catalog.prisma`)  |
| Oldest expiry sold first, expired never sold | `InventoryService.issueMany` → `allocateFefo`; `BATCH_EXPIRED` when a named expired batch is sold (`inventory/inventory.service.ts`) |
| Sell from a chosen batch                     | `IssueInput.batchId` (used today for write-offs)                                                                                     |
| Strip ↔ tablet conversion                    | `product_unit_conversions` (per-product factor for packaging units such as BOX), `priceForQuantity` (`catalog/domain/pricing.ts`)    |
| Expired stock kept apart                     | `BatchStatus` EXPIRED / QUARANTINED; adjustment reason EXPIRY                                                                        |
| Return to supplier by batch                  | `PurchaseReturnItem.batchId`, batch required for tracked products (`procurement/purchase-returns.service.ts`)                        |
| Customer return back into the same batch     | `SaleReturnItem.batchId`, `returnBatch()` (`sales/sale-returns.service.ts`)                                                          |
| Cancel a bill back into the same batches     | `sale-cancellation.service.ts` replays the movements with their `batchId`                                                            |
| Purchases with batch and expiry per line     | `PurchaseItem.batchNumber/expiryDate`, carried into `receive()`                                                                      |
| GST per product, tax-inclusive MRP billing   | `Product.isTaxable/hsnCode/gstRatePercent/taxMode`, org `defaultTaxMode = INCLUSIVE`                                                 |
| Per-line MRP on the bill                     | `SaleItem.mrpSnapshot` (product-level today)                                                                                         |
| Serial numbering, safe under concurrency     | `DocumentSequence` + `DocumentNumberService` (per branch, per series, per financial year)                                            |
| Seller details frozen on the bill            | `Invoice.sellerSnapshot` (JSON) — new licence fields fit without a column change                                                     |
| Append-only history enforced by the database | triggers on `stock_movements`, `sales`, `audit_logs`, ledgers (migrations)                                                           |
| Shop type                                    | `organization.settings.businessType`, `MEDICAL` already in `BUSINESS_TYPES` and on the sign-up screen                                |
| Roles and permissions                        | `packages/constants/src/permissions.ts`, custom roles (`POST /roles`)                                                                |

**Gaps** (what this spec adds): drug details on a product; units for tablets/strips/vials; **MRP per batch** and
pricing from it; batch shown and stored per bill line; licences and pharmacists per branch; supplier licence number;
prescriptions and the three registers; free quantity on purchases; month-year expiry entry; medical reports.

**Important constraint kept:** completed bills need the internet (TD-02). Offline, the cart and held bills are
saved and finished when the connection returns. Pharmacy billing follows the same rule, which also means a register
entry is never created offline and can never be lost or duplicated by sync.

---

## 4. Architecture decision

**One application (the existing modular monolith). No microservices.** Bills, stock, registers and khata must
change together in one database transaction (AGENTS.md rule 3); the register is part of the bill, not a separate
system. Medical features are new modules and tables inside the same NestJS API, Postgres database and Expo app,
following the layer rules of `SYSTEM_CONTEXT.md` §4:

| Layer | Change                                                                                                                                                                                                                                            |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1    | **Branch**: licences and pharmacists of a branch (new tables, owned by the branch/organization module).                                                                                                                                           |
| L2    | **Product Catalog**: drug details of a product (new 1:1 table), new units, batch-MRP pricing mode. **Supplier Accounts**: supplier licence no.                                                                                                    |
| L3    | **Inventory**: MRP on batches; `allocateForSale` returns the batches a sale will take, under lock. **Pharmacy (new module)**: prescribers, prescriptions, register entries. Depends on Catalog and Branch only.                                   |
| L4    | **Sales**: prices batch-MRP lines from the allocated batches, splits lines per batch, calls Pharmacy to write prescription and register rows in the same transaction. **Procurement**: MRP, manufacture date and free quantity on purchase lines. |
| L5    | **Reporting**: registers, expiry and batch reports (read-only).                                                                                                                                                                                   |

No module calls upward; Pharmacy never imports Sales.

---

## 5. Design

### 5.1 Branch licences and pharmacists

A drug licence belongs to the premises, so it is per **branch**.

- `branch_drug_licences`: `id, organization_id, branch_id, form (FORM_20 | FORM_21 | FORM_20B | FORM_21B | OTHER),
licence_number, valid_until (date, nullable), created_at, updated_at, deleted_at`. Unique per
  `(branch_id, form, licence_number)`.
- `branch_pharmacists`: `id, organization_id, branch_id, full_name, registration_number, council_state,
user_id (nullable link to a staff login), is_default, is_active, created_at, updated_at`. One default per branch.
- A branch "is a pharmacy" when it has at least one active licence. Billing a scheduled drug (§5.5) in a branch
  with no licence or no active pharmacist is refused (`PHARMACY_LICENCE_MISSING`, `PHARMACIST_MISSING`).
- At checkout, the licences and the pharmacist on the bill are copied into `Invoice.sellerSnapshot`
  (`drugLicences: [{form, number}]`, `pharmacist: {name, registrationNumber}`), so a later edit never changes an
  issued bill. A licence whose `valid_until` has passed shows a warning on Home; it does not block billing.

### 5.2 Medicines in the catalogue

- **Drug details** (`product_drug_details`, 1:1 with `products`, only for medicines):
  `product_id (PK), organization_id, generic_name (salt / composition, e.g. "Paracetamol 650 mg"), strength,
dosage_form (TABLET | CAPSULE | SYRUP | SUSPENSION | INJECTION | DROPS | OINTMENT | CREAM | GEL | INHALER | POWDER
| SACHET | DEVICE | OTHER), manufacturer, schedule (NONE | G | C | H | H1 | X), pack_size_text (as printed, e.g.
"10 tablets"), storage (NORMAL | COLD), created_at, updated_at`.
  - `schedule` drives the prescription rules (§5.5). G is informational (label caution only).
  - Search (`GET /products?q=`, today matching name, local name and SKU in `products.service.ts`) also matches
    `generic_name`, so the counter finds every brand of a salt.
- **Units** (global migration, like `20261118000000_unit_conversion_support`): `TAB` Tablet and `CAP` Capsule
  (COUNT, non-packaging, factor 1), and packaging units `STRIP`, `VIAL`, `AMPOULE`, `TUBE`, `SACHET`, `KIT`
  (factor set per product). Existing `BOTTLE`, `BOX`, `PCS` are reused.
  - A tablet medicine: base unit `TAB`, `STRIP = 10`, `BOX = 100`; sale units TAB and STRIP.
  - A syrup: base unit `BOTTLE`. An injection: base unit `VIAL`.
- **Pricing mode** on `products`: new column `price_source` (`CATALOGUE` default | `BATCH_MRP`). Kirana products
  stay `CATALOGUE` and are priced exactly as today. Medicines are `BATCH_MRP`: the selling price comes from the
  MRP of the batch being sold (§5.4). An optional `default_discount_percent` (column on `products`, 0–100) lets a
  chemist sell at "MRP less 10%".
- **GST**: medicines default to taxable, HSN 3004, 5%, tax-inclusive (MRP includes GST). The rate stays editable
  per product (nil for notified life-saving drugs). No rate is hard-coded in logic.
- A product with drug details must track expiry (`trackExpiry = true`) and batch numbers (`trackBatch = true`);
  the API enforces it.

### 5.3 MRP, manufacture date and free quantity on batches and purchases

- `inventory_batches` gains: `mrp` (Decimal 14,2, printed MRP of one pack), `mrp_unit_id` (the unit the MRP is
  printed for, e.g. STRIP), `mrp_factor` (base units in that unit, snapshot, e.g. 10), `manufactured_on` (date,
  nullable). All nullable, so existing kirana batches are untouched.
  - **MRP per base unit** = `mrp / mrp_factor` (computed, never stored rounded).
  - The same batch number received again with a **different MRP** is refused (`BATCH_MRP_MISMATCH`), exactly like
    the existing `BATCH_EXPIRY_MISMATCH`; the shop enters it as the batch the supplier printed.
- `purchase_items` gains: `mrp`, `mrp_unit_id`, `manufactured_on`, `free_quantity` (in the purchase unit,
  default 0). Received free goods enter stock at zero cost, so the batch's average cost falls to
  `line cost ÷ (paid qty + free qty)` through the existing weighted-average code. `purchase-math.ts` gets the free
  quantity; totals and the supplier payable are unchanged (free goods are not billed).
- `suppliers` gains `drug_licence_number` (nullable). It is shown on purchase reports (L8).
- **Expiry entry by month**: medicines print "EXP 03/2027". The product and purchase screens accept MM/YYYY for
  drug products and store the **last day of that month**. Existing `isExpired` then blocks sale from the next day.

### 5.4 Billing a medicine

**Price rule (L11).** For a `BATCH_MRP` line taken from batch `b`:

```
cap(line)   = round_down_to_paise( mrp(b) / mrp_factor(b) × baseQuantity(line) )
price(line) = round_down_to_paise( cap(line) × (100 − default_discount_percent) / 100 )
```

Rounding **down** guarantees the line never exceeds the pro-rata MRP. A typed price (`price.override`) may be
lower, never higher than `cap` (`PRICE_ABOVE_MRP`). Bill and line discounts work as today on top.

**Batch per line.** A cart line asks for a product and quantity; the server decides the batches.

1. In the checkout transaction, Sales calls the new `InventoryService.allocateForSale(tx, ctx, lines)`. It takes the
   same locks as `issueMany` (balance rows by product id, then batch rows by expiry) and returns the FEFO plan per
   line without writing.
2. A cart line covered by **one** batch stays one bill line. A line that spans **two batches with different MRP** is
   **split into one bill line per batch** (each priced and printed with its own batch, expiry and MRP). Two batches
   with the same MRP may also split; the bill stays truthful either way.
3. Sales prices every line from its batch, then calls `issueMany` with the explicit `batchId` of each line (locks are
   already held, so nothing can change in between), then writes the sale as today.
4. The counter may pick a batch (the strip in the customer's hand): `SaleItemDto.batchId` (optional). Expired
   batches stay unsellable.
5. Kirana (`CATALOGUE`) lines skip steps 1–2 and are priced before stock as now; a mixed bill does both.

**Stored per sale line** (`sale_items` gains nullable columns): `batch_id`, `batch_number_snapshot`,
`expiry_snapshot`, `manufacturer_snapshot`, `schedule_snapshot`. `mrp_snapshot` is filled from the batch for
medicines. Returns and cancellations then use the line's own batch.

**Preview** (`POST /sales/preview`) runs the same allocation **without locks**, so the cart shows batch, expiry and
price before payment; checkout re-allocates under lock and returns `PRICE_CHANGED` if the result differs from what
the client confirmed (the client re-previews).

### 5.5 Prescriptions and registers

New module **Pharmacy** (L3).

- `prescribers`: `id, organization_id, full_name, address, registration_number (nullable), phone (nullable),
created_at, updated_at, deleted_at`. Picked from a list or added at the counter.
- `prescriptions` (append-only): `id, organization_id, branch_id, sale_id, prescriber_id, prescriber_name,
prescriber_address (snapshots), patient_name, patient_address, patient_age (nullable), customer_id (nullable,
when the patient is a khata customer), prescription_date, prescription_ref (the doctor's Rx number, nullable),
pharmacist_id, pharmacist_name, pharmacist_registration (snapshots), created_by_id, created_at`.
- `pharmacy_register_entries` (append-only, DB trigger blocks UPDATE/DELETE like `stock_movements`):
  `id, organization_id, branch_id, register (PRESCRIPTION | H1 | X), serial_number, entry_type (SUPPLY | RECEIPT |
REVERSAL), occurred_at, sale_id, sale_item_id, purchase_id, purchase_item_id, prescription_id,
reverses_entry_id, product_id, product_name, generic_name, manufacturer, batch_number, expiry_date, quantity,
unit_code, prescriber_name, prescriber_address, patient_name, patient_address, supplier_name,
supplier_licence_number, bill_number, pharmacist_name, pharmacist_registration, created_by_id, created_at`.
  - Serial numbers come from `DocumentSequence` with new `DocumentType` values `RX_REGISTER`, `H1_REGISTER`,
    `X_REGISTER` (per branch, per financial year, gap-free under concurrency like bill numbers).

**When a bill contains a C, H, H1 or X drug:**

1. The app asks for prescriber (pick or add), patient name and address, prescription date; the pharmacist on duty
   defaults from the branch. Checkout without them is refused (`PRESCRIPTION_REQUIRED`).
2. In the same transaction as the sale: one `prescriptions` row; one `PRESCRIPTION` register entry per scheduled
   line (L2); additionally one `H1` entry per H1 line (L4) and one `X` entry per X line (L6).
3. The bill prints the prescription particulars and, per scheduled line, manufacturer, batch and expiry, so the bill
   itself is a valid memo (L3).
4. **Cancellation or return** of such a line adds a `REVERSAL` entry pointing at the original (nothing is edited or
   deleted). Registers therefore always reconcile with bills.
5. **Schedule X** is off by default. A shop turns it on per branch (`organization.manage`), and only roles with
   `pharmacy.schedule_x` may bill it. X purchases write `RECEIPT` entries (supplier, licence no., batch,
   manufacturer) so the X register shows receipts and supplies per drug (L6).
6. Retention: these tables are never purged. The retention job (`.github/workflows/retention.yml`,
   `modules/retention`) only touches idempotency keys, sessions, notifications and sync operations, and a test
   asserts it never deletes pharmacy rows.

**Substitution (L5):** salt search shows other brands, but for a scheduled line on a prescription the app shows
"Do not substitute without the prescriber's approval" and records only what was actually sold.

### 5.6 Permissions and roles

New keys in `packages/constants/src/permissions.ts`:

| Key                      | Meaning                                                    |
| ------------------------ | ---------------------------------------------------------- |
| `pharmacy.dispense`      | Bill Schedule C, H and H1 drugs (records the prescription) |
| `pharmacy.schedule_x`    | Bill Schedule X drugs                                      |
| `pharmacy.register.read` | View and print the prescription, H1 and X registers        |
| `pharmacy.manage`        | Manage branch licences, pharmacists and prescribers        |

A **Pharmacist** role preset is created for medical shops (sale + `pharmacy.dispense` + register read). A Cashier
can bill OTC and general items but not scheduled drugs unless the owner grants `pharmacy.dispense`. All checks are
on the server (AGENTS.md rule 6).

### 5.7 Reports (read-only, Reporting module)

1. **Prescription register**, **H1 register**, **X register** (per drug, receipts and supplies): date range,
   branch; on screen and as a PDF for the inspector, using the existing PDF code (`sales/domain/invoice-pdf.ts`
   style).
2. **Expiry**: expired stock (not for sale) and expiring by month (next 1/2/3/6 months), with value at cost.
3. **Batch-wise stock**: product, batch, expiry, MRP, quantity, cost.
4. **Purchase register**: date, supplier, supplier licence no., bill no., drug, batch, manufacturer, quantity (L8).
5. **Sales by schedule** and **GST by rate** (new: today's sales report gives only the GST total; this one groups
   taxable value and tax by rate and HSN, for the 5% / nil split of medicines).

### 5.8 Phone and computer screens

Same app, same components; medical fields appear only for drug products and pharmacy branches.

- **Settings → Licences & pharmacists** (per branch).
- **Product form**: "Medicine" toggle → generic name, strength, form, manufacturer, schedule, pack size; units and
  GST pre-filled (TAB + STRIP 10, HSN 3004, 5%); price comes from batch MRP.
- **Purchase / New stock**: per line batch, expiry (MM/YYYY), MRP and its unit, manufacture date, free quantity.
- **Billing**: each line shows batch · expiry · MRP and a "change batch" picker; a **Prescription** sheet opens when
  the cart has a scheduled drug; prescriber quick-pick; patient = customer shortcut.
- **Bill / PDF**: licence nos., pharmacist, per-line batch/expiry/manufacturer, prescription particulars.
- **Registers** screen (More → Registers) and the reports above.
- **Home** for a pharmacy: expiring this month, expired stock to return, licence expiry warning.
- **Offline cache** (`sync/products` payload) gains the drug details, so salt search works offline; batch
  allocation and checkout stay online (TD-02).

---

## 6. Database changes (all additive)

One migration per phase, hand-written SQL in its own migration where triggers are involved (AGENTS.md):

| Phase | Tables / columns                                                                                                                                                                                                                                      |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1    | `branch_drug_licences`, `branch_pharmacists`; units TAB, CAP, STRIP, VIAL, AMPOULE, TUBE, SACHET, KIT                                                                                                                                                 |
| M2    | `product_drug_details`; `products.price_source`, `products.default_discount_percent`                                                                                                                                                                  |
| M3    | `inventory_batches.mrp, mrp_unit_id, mrp_factor, manufactured_on`; `purchase_items.mrp, mrp_unit_id, manufactured_on, free_quantity`; `suppliers.drug_licence_number`                                                                                 |
| M4    | `sale_items.batch_id, batch_number_snapshot, expiry_snapshot, manufacturer_snapshot, schedule_snapshot`; `prescribers`, `prescriptions`, `pharmacy_register_entries` (+ append-only triggers); `DocumentType` += RX_REGISTER, H1_REGISTER, X_REGISTER |

Every new tenant table has `organization_id` (and `branch_id` where it belongs to a branch) and is filtered by it
in every query (AGENTS.md rule 5). Money stays `NUMERIC`, decimal strings over the API (rule 1).

---

## 7. Phases

Each phase ends with backend + phone/computer screens + tests passing (`pnpm check` and the real-database
integration tests), docs updated, and **owner approval before the next phase** (AGENTS.md workflow).

| Phase | Name                                | Delivers                                                                                                                                                                                                                                                           | Exit test (must pass)                                                                                                                                                                                                                                                                                                                            |
| ----- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M1    | Pharmacy branch set-up              | §5.1 licences & pharmacists, new units, `MEDICAL` sign-up defaults (categories: Tablets & Capsules, Syrups, Injections, Ointments, OTC & Wellness, Baby Care, Surgicals, Devices), Pharmacist role preset, licence & pharmacist on every bill of a pharmacy branch | Licence and pharmacist appear on the PDF and in `sellerSnapshot`; editing them later does not change old bills; another shop cannot read or change them (cross-tenant); kirana bill unchanged (snapshot test)                                                                                                                                    |
| M2    | Medicine catalogue                  | §5.2 drug details, salt search, TAB/STRIP selling, GST defaults, product form "Medicine" section                                                                                                                                                                   | Search by salt finds all brands; 1 strip = 10 tabs stock exactly at both levels; a drug product without expiry tracking is refused; kirana products unaffected                                                                                                                                                                                   |
| M3    | Batch MRP and medical purchasing    | §5.3 MRP/mfg date on batches and purchases, free quantity, supplier licence no., MM/YYYY expiry, `BATCH_MRP_MISMATCH`, new-stock screen                                                                                                                            | Free qty lowers average cost correctly (decimal tests); same batch with another MRP refused; payable unchanged by free goods; receive/return/cancel keep batch MRP                                                                                                                                                                               |
| M4    | Selling medicines and registers     | §5.4 batch-MRP pricing, per-batch line split, batch choice, preview; §5.5 prescriptions and registers, reversals; §5.6 permissions                                                                                                                                 | Price never above pro-rata MRP (property test over random MRPs and quantities); a sale spanning two MRPs splits into two lines; H1 sale without prescription refused; register serials gap-free under 20 concurrent bills; cancel/return writes REVERSAL; cashier without `pharmacy.dispense` refused; cross-tenant tests for every new endpoint |
| M5    | Reports, Schedule X, expiry returns | §5.7 registers as PDF, expiry and batch reports, purchase register, GST by rate and HSN; Schedule X switch, permission and receipt entries; "return expired stock to supplier" shortcut over the existing purchase return                                          | Register PDF matches bills for a date range; X register shows receipts and supplies; expired list equals batches past expiry; retention job leaves pharmacy rows (test)                                                                                                                                                                          |
| M6    | Pilot and polish                    | Pharmacy Home cards, offline salt search, landing-page medical section with real screens, user guide; one real pharmacy bills for a week                                                                                                                           | No blocking issue in the pilot week; all suites green                                                                                                                                                                                                                                                                                            |

Order is fixed by dependency: M3 needs M2's products; M4 needs M3's batch MRP; M5 reads M4's registers.

---

## 8. Exactly how it plugs into the kirana code

| Existing code                                                   | Change                                                                                                                                                                                     |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `catalog/products.service.ts` `priceLine()`                     | Unchanged for `CATALOGUE`. For `BATCH_MRP` returns quantity/unit/tax data and `needsBatchPrice: true`; price comes from Sales after allocation.                                            |
| `catalog/domain/pricing.ts`                                     | New pure `batchMrpPrice(mrp, mrpFactor, baseQuantity, discountPercent)` with the round-down rule (§5.4), unit + property tested.                                                           |
| `inventory/inventory.service.ts`                                | New `allocateForSale()` sharing the lock and FEFO code with `issueMany()` (refactor `planIssue` so both use it); `receiveIntoBatch()` stores MRP/mfg date and checks `BATCH_MRP_MISMATCH`. |
| `inventory/domain/stock.ts`                                     | `allocateFefo` unchanged; new helper to group allocations by MRP.                                                                                                                          |
| `sales/sales.service.ts` `checkout()` / `priceBill()`           | Two-step pricing for `BATCH_MRP` lines; line split; `batchId` on items; seller snapshot gets licences/pharmacist; calls `PharmacyService.record()` when scheduled lines exist.             |
| `sales/sale-returns.service.ts`, `sale-cancellation.service.ts` | Use `sale_items.batch_id` when present (falls back to today's logic for old/kirana lines); call `PharmacyService.reverse()`.                                                               |
| `sales/domain/invoice-pdf.ts`                                   | Prints licence nos., pharmacist, batch/expiry/manufacturer per line and prescription block only when present.                                                                              |
| `procurement/purchases.service.ts`, `domain/purchase-math.ts`   | MRP, mfg date, free quantity on lines; X receipts → Pharmacy.                                                                                                                              |
| `procurement/suppliers.service.ts`                              | `drugLicenceNumber` field.                                                                                                                                                                 |
| `sync/` products feed                                           | Includes drug details.                                                                                                                                                                     |
| `packages/constants`                                            | Permissions (§5.6), schedule and dosage-form lists.                                                                                                                                        |
| `packages/validation`                                           | Product form and purchase line rules for medicines (MM/YYYY expiry, MRP required for `BATCH_MRP`).                                                                                         |
| `apps/mobile`                                                   | Screens in §5.8; `price_source`-aware cart (shows server-priced lines from preview).                                                                                                       |

Nothing is removed or renamed. Kirana lines take the same path as today; their tests are the regression guard.

---

## 9. Tests (added per phase)

- Pure unit and property tests: batch-MRP price never exceeds pro-rata MRP; rounding; free-quantity cost; MM/YYYY
  → last day of month; line split by MRP.
- Real-database integration tests (pattern of `test/integration/*.int-spec.ts`): end-to-end purchase → sale →
  return → cancel with batches and registers; concurrent bills on the last strip and on register serials;
  permission refusals; **cross-tenant test for every new endpoint**; kirana regression (existing suites unchanged).
- Mobile unit tests for form rules and cart display.

---

## 10. Risks

| Risk                                                                 | Handling                                                                                                                                    |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Checkout pricing order changes for medicines                         | Only for `BATCH_MRP` lines, behind tests; kirana path untouched; property tests on price caps                                               |
| Large catalogues (pharmacies stock 3,000–10,000 items)               | Existing keyset pagination and indexes; add index on `product_drug_details(organization_id, generic_name)`; load-test 10,000 products in M2 |
| Rules change (a draft amendment on H/H1/X was reported in Sept 2026) | Registers are data-driven (schedule per product, register per schedule); a new field is an additive column                                  |
| Shop declares memo-book vs register route                            | Both are produced from the same data (§2), no setting needed                                                                                |
| Compliance claims                                                    | The app records and prints; the shop remains responsible. Landing page says "helps you keep" registers, never "certified compliant".        |

---

## 11. Inputs needed from the pilot pharmacist (content only, no design change)

1. Their drug licence form(s) and number format, pharmacist registration format (to set field hints).
2. Which register route they declared (memo book or register) — informational, both are supported.
3. Their usual default discount on MRP (sets the product default; per-product editable).
4. Category list and the 50 fastest-moving items (for the starter catalogue and the demo).
5. Three real bills and one page of their H1 register (to match the printed layout).

---

## 12. Sources

- Rule 65, Drugs and Cosmetics Rules, 1945 — consolidated text: https://indiankanoon.org/doc/147665881/
- Schedule H1 register format (NHSRC): https://www.nhsrcindia.org/sites/default/files/2021-07/Attachment%20A%2C%20Schedule%20H1%20register%20and%20NDPS%20Forms.pdf
- Retail drug licence procedure (Delhi Drugs Control): https://drugs.delhi.gov.in/drugs/procedures-obtaining-licences
- Pharmacist requirement for licences: https://www.indiafilings.com/learn/drug-license
- Loose quantity at pro-rata MRP (NPPA drug pricing FAQ): https://vikaspedia.in/health/nrhm/national-health-policies/faqs-on-drug-pricing
- GST on medicines after 22-09-2025: https://tallysolutions.com/gst/hsn-code-3004-product-classification-gst-rate-business-filing-guide/ and https://www.business-standard.com/economy/news/gst-2-finance-ministry-no-relabel-medicines-stock-125091601334_1.html
- Proposed amendment on Schedule H, H1, X (Sept 2026, draft): https://www.biospectrumindia.com/public/article/pdf/28496
- Market baseline (pharmacy billing features): https://accountune.com/medical-store-billing-software, https://vyaparapp.in/free/billing-software-for-retail-shop/chemist-store, https://community.gofrugal.com/portal/en/kb/articles/strip-wise-sales-and-sales-return-in-pharmacy-vertical
- Open-source reviewed (reference only, not reused): https://github.com/JustAGek/Medics, https://www.github.com/drkNsubuga/PharmaSpot

The legal summary is drawn from consolidated and secondary copies; the shop's pharmacist should confirm the bill
and register layouts against the official gazette text before go-live (§11).
