# Shared medicine catalogue

Decision record: `docs/decisions/ADRs/002-shared-medicine-catalogue.md`. Code: `apps/api/src/modules/medicine-catalogue`,
`apps/api/src/import-medicine-catalogue.ts`, `apps/mobile/src/pharmacy/catalogue.ts`, `CatalogueSuggest.tsx`,
`app/pharmacy/catalogue-add.tsx`.

## 1. What it does

A medical shop types 3 letters of a brand or salt and picks a medicine. The app fills in **brand, salt(s), strength,
company, form and pack**. The shop adds MRP, prices, batch and expiry itself, as before. Nothing is stored in the shop
until it presses Save, and what is saved is a **copy** in the shop's own products.

## 2. Data model (migration `20261209000000_medicine_catalogue`)

| Table                                       | Rows (first load) | Holds                                                                |
| ------------------------------------------- | ----------------: | -------------------------------------------------------------------- |
| `medicine_catalogue`                        |           253,786 | brand, company, composition, pack, form, dosage form, strip quantity |
| `medicine_catalogue_companies`              |             7,646 | company names                                                        |
| `medicine_catalogue_packs`                  |             1,929 | "strip of 10 tablets": container, quantity, unit                     |
| `medicine_catalogue_compositions`           |            11,891 | salt combination text, `incomplete` flag                             |
| `medicine_catalogue_composition_substances` |            18,161 | composition → substance + strength, in order                         |
| `medicine_catalogue_substances`             |             1,727 | single substances (Paracetamol, Amoxycillin, ...)                    |

Search uses two expression trigram indexes on `regexp_replace(lower(name), '[^a-z0-9]+', '', 'g')`, so "dolo 650",
"Dolo-650" and "DOLO650" match. There is no stored copy of the search key. All tables are read-only by trigger.

Measured size: **about 72 MB** (28 MB rows, 38 MB indexes, 6 MB lookups). A re-import does not change it.

## 3. Cleaning rules (import command; tested in `domain/clean.spec.ts`)

| Rule                                                                                            | Rows affected (first load) |
| ----------------------------------------------------------------------------------------------- | -------------------------: |
| Collapse spaces, plain dashes and quotes, remove invisible characters (names)                   |                      1,467 |
| Same for company names                                                                          |                      2,553 |
| Same for salt columns                                                                           |                    112,062 |
| Exact duplicates (same brand + company + pack) dropped                                          |                        187 |
| Names with non-ASCII characters normalised                                                      |                         30 |
| Company spellings merged (case, "Ltd."/"Limited", "&"/"and"); the most common spelling is shown |                          2 |
| Pack label parsed to container / quantity / unit                                                |           all (0 unparsed) |
| Full salt text used when present, else the two short columns                                    |    7,482 full / rest short |
| Possibly missing third salt flagged (`incomplete`)                                              |                    109,779 |
| Discontinued kept, labelled and ranked last                                                     |                      7,894 |

Form mapping (from the pack unit, then the brand name): tablets → TABLET (152,501), capsules → CAPSULE (22,166),
syrup / suspension / oral solution / drops → SYRUP (27,849), injection / vial / ampoule / pen → INJECTION (32,978),
cream / ointment / gel → OINTMENT (8,408), everything else → OTHER (9,884) with a readable dosage form ("Eye Drop").
Strip quantity is kept for tablets and capsules (1–1000).

Not imported: price, description, side effects, interactions.

## 4. API

| Endpoint                                   | Permission     | Notes                                                                 |
| ------------------------------------------ | -------------- | --------------------------------------------------------------------- |
| `GET /medicine-catalogue/status`           | `product.read` | `{ available, medicines }`, cached 10 minutes                         |
| `GET /medicine-catalogue/search?q=&limit=` | `product.read` | 3+ letters/digits; brand prefix, then brand contains, then salt; ≤ 50 |
| `GET /medicine-catalogue/:id`              | `product.read` | one medicine, 404 when unknown                                        |

Order: brand starts with the text (whole-word match first, so "pan" shows "Pan 40" before "Pany"), then brand
contains it, then the salt matches. Discontinued medicines come last within each group, then shorter names.

Each result: `name, company, form, dosageForm, packLabel, packQuantity, salts[{name,strength}], genericName,
strength, compositionIncomplete, topical, discontinued, scheduleSuggestion{schedule,basis,source} | null, inShop`.

## 5. Schedule suggestions

`domain/schedules.ts`, tested in `schedules.spec.ts`.

- **Source:** CDSCO consolidated Drugs Rules, 1945: Schedule H entries 1–551, Schedule H1 entries 1–48 and
  Schedule X. The official text has spelling mistakes ("Aliopurinol", "Primonidine", "Teratolol",
  "Tniacetazone", ...), which are corrected here. Omitted entries ("\*\*\*\*") are left out.
- **Later changes:** Pregabalin → H1 (G.S.R. 377(E), 13 May 2026); Acitretin → H (2022).
- **Classes:** Schedule H names some classes without listing members: Antibiotics (entry 32), Corticosteroids
  (127), androgenic / oestrogenic / progestational substances (31), ergot alkaloids, phenothiazines,
  sulphonamides, rauwolfia, halogenated hydroxyquinolines, and parenteral iron. Common members are listed. A match
  gives `basis: CLASS`.
- **Matching:** salt words are removed ("Amlodipine Besylate" → amlodipine) and spellings unified (Amoxycillin =
  Amoxicillin, sulph = sulf, oestr = estr). The strictest match over all salts wins (X > H1 > H), and a named
  entry beats a class at the same level.
- **External use:** Schedule H note 2 exempts most topical products unless they contain a steroid (note 4).
  Results carry `topical` and the app says so. It does not drop the suggestion.
- **First load:** 149,660 rows suggest H (20,133 of them by class), 36,533 suggest H1, 56 suggest X, and 67,537
  have none. Many medicines approved after 2006 (metformin, rosuvastatin, ondansetron, itraconazole, ...) are not
  on the official lists, so they correctly get none.

**The app never treats "no suggestion" as "no schedule".** On New medicine, picking such a medicine blocks Save
until a schedule chip is tapped. On Add from medicine list, such rows show "Choose" and block Add, until each is
chosen or "Mark the rest OTC" is pressed on purpose.

## 6. Loading and updating (operations)

```bash
pnpm --filter @ksms/api build
# clean and report only; touches no database
pnpm --filter @ksms/api catalogue:import -- --file /path/updated_indian_medicine_data.csv --dry-run --report report.json
# write (DIRECT_URL, or DATABASE_URL); one transaction; about 30 s against Neon
pnpm --filter @ksms/api catalogue:import -- --file /path/updated_indian_medicine_data.csv --confirm
```

- Apply the migration first (normal CI deploy). The import never runs at app start.
- It is idempotent: rows are keyed by `(source, source_id)`. Unchanged rows are not rewritten. Rows missing from a
  newer file are deleted, which is safe because shops hold copies.
- The CSV is **not** committed to git.
- **Production only after the legal opinion and pharmacist review in ADR-002, Decision 8.**
- To remove it completely: `TRUNCATE` inside a transaction with `SET LOCAL ksms.catalogue_import = 'on'`, or drop
  the tables in a new migration.

## 7. Mobile

- **New medicine** (`app/pharmacy/medicine-new.tsx`): after 3 letters in Brand name, up to 6 suggestions appear.
  A tap fills salt, strength, company, form and strip size, and sets the suggested schedule. A note says the details
  came from the list, and warns when a salt may be missing, the shop already has the name, or the medicine is
  discontinued. Dosage form and pack label are sent only while the name and form still match the pick.
- **Add from medicine list** (`app/pharmacy/catalogue-add.tsx`, More → "Add from medicine list", and a card on
  Import medicines): search, tick many, confirm each schedule, then add them all through
  `POST /pharmacy/medicines/import` (at most 300). Medicines already in the shop are greyed out. When the
  catalogue is not loaded, the screen says so and points to Import.

## 8. Tests

- `domain/clean.spec.ts`, `domain/schedules.spec.ts`, `import-medicine-catalogue.spec.ts` (CSV parser): unit.
- `test/integration/medicine-catalogue.int-spec.ts` (real Postgres): empty before import; the app cannot write
  (INSERT/UPDATE/DELETE rejected); search ignores hyphens and spaces; prefix first, discontinued last; under 3
  letters returns nothing; salt search; H and H1 suggestions; topical; no price fields in the response; `inShop`
  for the own shop only (cross-tenant); status, 404 and 401.
- `apps/mobile/src/pharmacy/catalogue.spec.ts`: import-row limits, schedule wording, never "none" by default.

## 9. Still to do

- Legal opinion on the dataset (blocks the production load).
- Pharmacist review of `schedules.ts`. Check the CDSCO notifications page for Schedule H1 entries 49–52 and newer
  amendments.
- Next milestone: a review queue in the admin panel for shop-reported corrections, and barcode → medicine links
  built from shops' scans.
