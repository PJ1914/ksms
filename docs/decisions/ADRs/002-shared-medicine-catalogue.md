# ADR-002 — Shared medicine catalogue

- Status: Accepted (built 2026-12-09; production load gated, see Decision 8)
- Deciders: product owner

## Context

A new medical shop has 1,000+ medicines to set up. Typing brand, salt, strength, company, form and pack for each one
takes days. A public dataset of about 254,000 Indian medicine brands
(junioralive "Indian-Medicine-Dataset", updated CSV) covers most of what a pharmacy stocks. The owner asked for
**names, company, salt, strength, form and pack only**: no MRP, selling price, batch or expiry. Those belong to
the shop and to each batch.

Every shop needs the same reference data, so one shared copy is needed, not 350 copies. But AGENTS rule 5 says
every tenant query filters by `organization_id`.

## Decision

1. **One shared, read-only table set** in the same Neon Postgres: `medicine_catalogue` plus lookup tables for
   companies, packs, substances and compositions (migration `20261209000000_medicine_catalogue`). No
   `organization_id`, because this is reference data, not tenant data. This is a **contained exception** to rule 5,
   like the platform plane in ADR-001.
2. **No shop writes to it.** A DB trigger rejects INSERT/UPDATE/DELETE/TRUNCATE unless the import command sets
   `SET LOCAL ksms.catalogue_import = 'on'` inside its own transaction. The API has no write endpoint.
3. **Picking COPIES.** When a shop picks a medicine, the app sends it through the existing
   `POST /pharmacy/medicines` or `/pharmacy/medicines/import`. The shop's product is its own row with its own
   `organization_id`. Nothing in tenant tables references the catalogue, so the catalogue can be reloaded,
   corrected or removed without touching any shop.
4. **The only tenant data the module reads** is the caller's own product names (`inShop`), filtered by
   `organization_id`. A cross-tenant integration test covers it.
5. **Its own module** `medicine-catalogue`, which imports no other module (`architecture.spec.ts`). Endpoints:
   `GET /medicine-catalogue/status`, `/search?q=` (3+ letters, at most 50 results) and `/:id`, all needing
   `product.read`.
6. **Same database, not DynamoDB, Firestore or a separate RDS.** Postgres already has `pg_trgm` for partial and
   misspelled-name search. A second store would add cost, latency, credentials and backups for about 70 MB of
   read-only data. Integer keys (not UUIDs) because the rows are never created by the app and never leave it.
7. **Schedules are suggestions, computed from code.** `domain/schedules.ts` holds Schedule H, H1 and X from the
   CDSCO consolidated Drugs Rules, 1945, plus Pregabalin to H1 (G.S.R. 377(E), 13 May 2026). The API works out the
   strictest suggestion (X > H1 > H) at read time, so a list change ships with a deploy and needs no re-import. The
   app **never** turns a missing suggestion into "no schedule": the shop must choose.
8. **Loaded only by command, and production waits for two checks.** `pnpm --filter @ksms/api catalogue:import`
   (dry run, report, `--confirm` to write) never runs at app start. Before loading **production**:
   - **Legal:** the dataset's origin is unclear (MIT-licensed repository, but likely scraped from a pharmacy
     website). Get a written legal opinion that it may be used commercially, or replace it with a licensed source.
   - **Pharmacist:** a registered pharmacist reviews `schedules.ts`.
     Until both are done, load only dev or staging databases.
9. **Marketing:** do not advertise "250,000 medicines". Say "search a large medicine list; check each entry
   against the pack".

## Consequences

- About 72 MB of Postgres storage (measured: 28 MB rows, 38 MB indexes, 6 MB lookups). It stays the same size after
  a re-import, because unchanged rows are not rewritten.
- Searches take 60–90 ms from a laptop in India to Neon Singapore. A worst-case term that matches half the table
  ("tab") takes about 0.5 s.
- About 43% of rows (109,779) come from two "short" salt columns that hold at most two salts. A third salt may be
  missing. Those rows carry `incomplete = true`, and the app tells the shop to check the strip.
- Many medicines approved after 2006 (metformin, rosuvastatin, ondansetron, ...) are not named on the official
  Schedule H list, so they get no suggestion. That is correct ("not on the lists we have"), not a bug.
- Reloading a newer CSV updates in place and removes rows that disappeared. Shops' copied products are unaffected.

## Rejected

- Per-shop copies of the dataset (350 × 72 MB, and fixes would need 350 updates).
- Scraping pharmacy websites (terms of use and legal risk).
- Storing MRP from the dataset (stale and shop-specific; the owner asked for none).
