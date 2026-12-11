# Fertilizer, seeds and pesticides shop (agri): what is built

This file has two parts. **Part 1** is what is implemented today. **Part 2** is the spec and the legal research
behind it (GitHub issues #29 to #36).

# Part 1: what is built

One application. Agri behaviour switches on **per shop** (`organizations.settings.businessType = 'AGRI'`, set at
sign-up or by the platform admin), **per product** (a `product_agri_details` row) and **per branch** (an agri
licence). Kirana and medical shops are untouched: every new column elsewhere is nullable or has a default.
See ADR-003.

## Shop set-up

- Sign-up or the admin switch adds the starter categories and the role **Counter staff (agri)** (billing and farmer
  khata; no price changes, no discounts). Nothing is removed on a switch back.
- Permissions: `agri.manage`, `agri.register.read`.
- The app uses a green palette. Colours are fixed when the app starts.
- Licences (`FERTILIZER`, `PESTICIDE`, `SEED`, `OTHER`) are printed on the bill and frozen in the invoice snapshot.
  Home warns when one has expired or expires within 30 days.

## Data (migrations `20261210000000_agri`, `20261210000100_agri_guards_seed`)

- `product_agri_details`: kind, composition, formulation, manufacturer, registration number, toxicity label,
  crop, variety, seed class, subsidised flag, pack size, crops it is used for.
- `crop_kits`, `crop_kit_items`.
- `pos_stock_checks`: append-only (DB trigger).
- Customers: village, dealer flag and dealer licence number. Suppliers: source certificate (Form O) and return
  window in days. Sales: PoS receipt number and harvest due date.

## Rules

| Kind           | Batch | Expiry | Price from batch MRP | Starting GST          |
| -------------- | ----- | ------ | -------------------- | --------------------- |
| Fertilizer     | yes   | no     | yes                  | 5%                    |
| Micronutrient  | yes   | yes    | yes                  | 5%                    |
| Bio fertilizer | yes   | yes    | yes                  | 5%                    |
| Pesticide      | yes   | yes    | yes                  | 18%                   |
| Bio pesticide  | yes   | yes    | yes                  | 5%                    |
| Seed           | yes   | yes    | yes                  | 0% (owner to confirm) |
| Tool           | no    | no     | no                   | 18%                   |

- A price above MRP is refused. Oldest expiry is sold first. Expired stock is never sold.
- Subsidised fertilizer and pesticide bills need a farmer with a village (shop setting, on by default).
- The PoS receipt number is optional unless the shop requires it. A 12-digit number is refused so an Aadhaar
  number is never stored.
- A credit bill falls due at the end of the current season (Kharif June to October, Rabi November to March;
  both editable) unless the counter picks another date.

## Screens

| Screen                                               | File (`apps/mobile/`)                             |
| ---------------------------------------------------- | ------------------------------------------------- |
| Home                                                 | `src/agri/AgriHome.tsx`                           |
| Add or edit product, import (with a 40-item sample)  | `app/agri/product-new.tsx`, `app/agri/import.tsx` |
| Crop kits                                            | `app/agri/kits.tsx`                               |
| Bill extras (farmer, PoS receipt, due date, add kit) | `src/agri/AgriBillCard.tsx`                       |
| Village dues and WhatsApp reminder                   | `app/agri/dues.tsx`                               |
| Farmer details on the customer page                  | `src/agri/FarmerCard.tsx`                         |
| Supplier certificate and return window               | `src/agri/SupplierAgriCard.tsx`                   |
| Registers and reports                                | `app/agri/registers.tsx`                          |
| Stock and rate board                                 | `app/agri/board.tsx`                              |
| PoS stock check                                      | `app/agri/pos-check.tsx`                          |
| Expiry and returns                                   | `app/agri/expiry.tsx`                             |
| Insights                                             | `app/agri/insights.tsx`                           |
| Licences, settings                                   | `app/agri/licences.tsx`, `app/agri/settings.tsx`  |

Receiving stock, the order list and the batch-wise stock count reuse the pharmacy screens.

## Still to confirm with the pilot shop

Register layouts against the state's official format, licence number formats, the category and kit lists, the GST
rate for seeds, and whether a Telugu or Hindi screen is needed.

# Part 2: specification

## What the law asks

| Law                                    | Shop must                                        | App answer                                                     |
| -------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------- |
| Fertiliser (Control) Order 1985, cl. 3 | Never sell above the fixed maximum price         | Server refuses a price above MRP                               |
| FCO cl. 4                              | Display the day's opening stock and prices       | Stock and rate board                                           |
| FCO cl. 5, Form M                      | Numbered memo for every sale                     | Agri bill PDF                                                  |
| FCO Form N                             | Daily stock register                             | Built from stock movements                                     |
| Insecticides Rules 1971                | Cash memo, batch, register of dealer sales       | Batch per line, pesticide dealer register                      |
| Seeds (Control) Order 1983             | Memo, daily stock display, monthly return        | Memo, monthly seed statement                                   |
| DBT / iFMS PoS                         | Subsidised fertilizer sold on the government PoS | No integration (no public API); receipt number and stock check |

These come partly from secondary sources (see issue #36). The pilot shop and the state agriculture office confirm
the formats before go-live.

## Out of scope

Aadhaar capture, iFMS integration, wholesale distributor features, interest on farmer credit, languages other than
English.
