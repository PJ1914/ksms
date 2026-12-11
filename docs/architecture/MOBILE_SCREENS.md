# Phone screens (through Phase 9)

Built 2026-11-21 on top of the early slice (TD-61..64). Code: `apps/mobile/app/` (screens), `apps/mobile/src/` (shared code). Shared, tested logic (cart, request builders, form rules) lives in `packages/validation` so the phone and the API tests use the **same** code.

## How the phone works with the server

- The phone never works out money. Prices, discounts, rounding, stock and credit limits are decided by the server. While a bill is being built the screen asks `POST /sales/preview`, which runs the same pricing code as checkout, saves nothing, and also warns about low stock and credit limits.
- Every request that moves stock or money carries an **Idempotency-Key**. The same key is reused while the request is unchanged, so a retry after a bad signal cannot sell or pay twice, and a new key is made as soon as anything changes. The till keeps its key above the screen, so leaving and coming back to the bill does not lose it.
- Amounts and quantities are decimal strings everywhere in the app. Comparisons use `decimal.js` helpers, never JavaScript numbers.
- Screens show or hide buttons by permission, but the server enforces every permission.

## Screen map

| Tab / route                  | What it does                                                                                                                                                                | Needs                                                         |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| **Home**                     | Today at a glance: bills today, low stock, expiring in 30 days, customers owing, suppliers you owe (exact counts; each opens its list)                                      | each count needs its own read permission                      |
| **Stock**                    | Stock list with search, filters (All, Low stock, Expiring), add product                                                                                                     | `stock.read`, `product.manage`                                |
| `product/[id]`               | Product page: prices, units, barcodes, stock, batches with expiry warnings, recent movements; buttons to set opening stock, add stock, remove stock                         | `product.read`, `stock.adjust`                                |
| `stock-adjust`               | Opening stock / add / remove, in any unit, with batch and expiry for tracked products                                                                                       | `stock.adjust`                                                |
| **Billing**                  | New bill / continue the bill, held bills, today's bills                                                                                                                     | `sale.create`, `sale.read`                                    |
| `sale/new`                   | The till: items, quantity, discount, typed price, customer, live totals from the server, stock and credit warnings, split payment (cash, UPI, card, bank), khata, hold, pay | `sale.create` (+ discount / price / credit-limit permissions) |
| `sale/add-item`, `sale/scan` | Search by name, SKU or barcode, or scan with the camera; pick the unit and see the server's price for that quantity                                                         | `sale.create`                                                 |
| `sale/customer`              | Choose the customer for khata (or walk-in)                                                                                                                                  | `customer.read`                                               |
| `sale/[id]`                  | A bill: items, payments, khata, returns; cancel (with reason); return goods                                                                                                 | `sale.read`, `sale.cancel`, `sale.return`                     |
| `sale/return`                | Return goods: quantity per line, back on the shelf / damaged / expired, refund by cash, UPI or off khata                                                                    | `sale.return`                                                 |
| `held-bills`                 | Carts parked at the counter; pick one to continue, or discard                                                                                                               | `sale.create`                                                 |
| **Khata**                    | Customers with what they owe, search, "owe money" filter, add customer                                                                                                      | `customer.read`, `customer.manage`                            |
| `customer/[id]`              | A customer: balance, credit limit (change it), switch off/on, khata statement                                                                                               | `customer.read`, `ledger.read`                                |
| **More**                     | Profile, branch switcher (if more than one), links to Suppliers and Purchases, sign out                                                                                     |                                                               |
| `suppliers`, `supplier/[id]` | Suppliers with what you owe, add supplier, statement, switch off/on                                                                                                         | `supplier.read`, `supplier.manage`                            |
| `supplier/pay`               | Pay a supplier: oldest unpaid purchases are settled first, any extra stays as an advance                                                                                    | `supplier.payment`                                            |
| `purchases`, `purchase/[id]` | Purchases with filters (waiting for goods, unpaid); a purchase: receive goods, pay, send goods back, cancel                                                                 | `purchase.read`, `purchase.create`, `purchase.cancel`         |
| `purchase/new`               | Choose supplier and items (unit, quantity, price, discount, batch and expiry), freight, "goods have arrived"                                                                | `purchase.create`                                             |
| `purchase/return`            | Send goods back to the supplier, naming the batch for tracked products                                                                                                      | `purchase.cancel`                                             |
| `gst-settings`               | Turn shop GST on or off, choose default price mode (tax inclusive/exclusive), and set branch GSTIN, 2-digit state code and address                                          | `organization.read`, `organization.manage`, `branch.manage`   |

## What the phone does NOT do yet

- Charts, and exporting a report as PDF or a spreadsheet.
- Offline completed sales, collections, stock changes, or customer creation (online-first per TD-02; read cache, draft bills, and held-bill sync are live from Phase 14).
- Thermal Bluetooth printing (invoices and collection receipts can be shared via the Android share sheet on `sale/[id]` and `customer/pay`).

## Testing

- `packages/validation` unit tests (cart, forms, payloads) and `apps/mobile` unit tests (formatting, errors) run in `pnpm check` and CI.
- `apps/api/test/integration/mobile-screens.int-spec.ts` replays the requests of every screen, built by the app's own code, against a real database.
- The Android bundle is built in CI (`expo export`).
- **The screens themselves have not been exercised on a physical phone by the build.** That check belongs to the owner (see `docs/guides/PHONE_TESTING.md`).

## Screens added with Phases 11 and 12

| Screen                  | File                      | What it does                                                                                                                                                           |
| ----------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Collect from a customer | `customer/pay.tsx`        | Record a khata payment, choose the mode and the collecting agent, see the receipt number and remaining due or advance                                                  |
| Add a khata entry       | `customer/adjust.tsx`     | Add what a customer took without a bill, an opening balance or a reduction (reduction and opening balance need `khata.adjust`; the button shows for `customer.manage`) |
| Reports hub             | `reports/index.tsx`       | The reports this role may open                                                                                                                                         | the `report.*` permissions                       |
| Sales                   | `reports/sales.tsx`       | Net sales, bills, GST, credit and returns for a period; by day, product, category, customer, payment mode or cashier                                                   | `report.sales` (profit columns: `report.profit`) |
| Profit and expenses     | `reports/profit.tsx`      | Revenue, gross profit, expenses, stock written off and net profit (estimates)                                                                                          | `report.profit`                                  |
| Cash flow               | `reports/cash.tsx`        | Money in and out by payment mode, daily closing differences                                                                                                            | `report.financial`                               |
| Money owed              | `reports/dues.tsx`        | What customers owe and what the shop owes suppliers                                                                                                                    | `report.financial`                               |
| Collections             | `reports/collections.tsx` | Khata collected by agent and by day                                                                                                                                    | `report.financial`                               |
| Day book                | `reports/day-book.tsx`    | Everything that happened on a day, with earlier and later day buttons                                                                                                  | `report.financial`                               |
| Purchases               | `reports/purchases.tsx`   | What was bought per day                                                                                                                                                | `report.purchases`                               |
| Stock                   | `reports/stock.tsx`       | Stock value, expired and expiring stock, fast sellers and slow stock                                                                                                   | `report.inventory`                               |
| Collections             | `collections.tsx`         | List and search receipts, reverse a receipt (owner / manager)                                                                                                          |
| Collection agents       | `collection-agents.tsx`   | Agents, their customers and totals                                                                                                                                     |
| Expenses                | `expenses.tsx`            | List, add, cancel expenses and categories                                                                                                                              |
| Cash book               | `cashbook.tsx`            | Cash in/out lines with totals, manual cash in / out                                                                                                                    |
| Daily closing           | `daily-closing.tsx`       | Expected cash, count and close the day (asks for confirmation first, it cannot be undone)                                                                              |

## Screens & offline support added with Phase 14

| Screen / component   | File                            | What it does                                                                                                                                                                             |
| -------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sync & offline cache | `sync.tsx`                      | Connection/sync status, last sync time, manual **Sync now**, cached counts (products, categories, units, customers), pending queue, and **Retry / Discard** for failed held-bill uploads |
| Sync status banner   | `src/components/SyncBanner.tsx` | Live online/offline/syncing/pending/failed indicator on Home and Billing; taps through to `/sync`                                                                                        |

- **SQLite read cache (`expo-sqlite`)**: products (with conversions, prices, barcodes), categories, units, and customers refresh via `/sync/*` and back offline fallback on `sale/add-item`, `sale/scan`, `sale/customer`, and `(tabs)/khata`.
- **Draft & held bills**: the active cart persists in SQLite per `(org, user, branch)`; holding a bill saves locally and queues a `HELD_BILL_UPLOAD` outbox item uploaded idempotently (`Idempotency-Key`) with exponential backoff. Checkout remains strictly online-only (TD-02).
- **Cache clearing**: all SQLite tables are wiped on sign-out and whenever another user or shop signs in on the device.

## Screens added with Phase 15

| Screen                   | File                                  | What it does                                                                                                                                       | Needs                          |
| ------------------------ | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Notifications            | `notifications.tsx`                   | In-app alerts (low stock, expiring batches), unread filter, mark read / read all, check branch alerts                                              | authenticated                  |
| Edit product & price     | `product-edit.tsx`                    | Edit product name, local name, category, status, MRP, reorder level, GST config, base selling price, and attach/remove barcodes (with camera scan) | `product.manage`               |
| Stock & Add product scan | `(tabs)/stock.tsx`, `product-new.tsx` | Camera barcode scan (`BarcodeScannerModal`) in Stock jumps to the product or opens Add product pre-filled with the scanned barcode + optional MRP  | `stock.read`, `product.manage` |
| Categories               | `categories.tsx`                      | List, add, rename and delete empty product categories                                                                                              | `category.manage`              |
| Collection receipt       | `customer/pay.tsx`                    | Added **Share receipt** via Android share sheet on the collection confirmation screen                                                              | `collection.create`            |

## Staff and roles (More tab, "Team")

All of it uses the existing server endpoints (`/employees`, `/roles`, `/invitations`, `/branches`, `/auth/accept-invitation`); the server decides who may do what, the phone only hides what a role cannot use.

| Screen                  | File               | What it does                                                                                                                          | Needs                                 |
| ----------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Staff                   | `staff.tsx`        | People, their roles, invitations waiting to be used (cancel one), links to invite and to roles                                        | `employee.read` (`invitation.manage`) |
| Staff member            | `staff/[id].tsx`   | Change role and branches, switch off or on, unlock sign-in. The owner and your own account cannot be changed                          | `employee.manage`                     |
| Invite someone          | `staff-invite.tsx` | Mobile number, role, branches; shows the one-time code (72 hours, shown once) with a Share button                                     | `invitation.manage`                   |
| Roles                   | `roles.tsx`        | Every role, what it covers by section, how many people hold it                                                                        | `role.read`                           |
| Role                    | `role-edit.tsx`    | Make or change a role by ticking plain-English permissions in sections; delete an unused custom role. Owner role is read-only         | `role.manage`                         |
| Join with an invitation | `login.tsx`        | "I have an invitation code": code, name, password. Someone who already has an account with that number enters their existing password | none (public)                         |

An owner who works alone can choose "No, I work alone" on the More tab (or on the Staff screen): the Team group is then hidden. The choice is a display setting kept on the phone per shop (`src/prefs/staff-pref.ts`), not a permission, and "I have staff now" brings the options back. Other roles with the permission always see the Team group.

## Calculator (Home, quick actions)

`app/calculator.tsx`, engine in `src/utils/calc.ts` (exact decimal maths, no floats). Shop-style percent
(`200 + 18%` = 236, `500 − 10%` = 450, `200 × 5%` = 10), × ÷ before + −, Indian number grouping, a tape of the
last 20 results, GST add/remove at 5/12/18/28% with the CGST/SGST split, and "customer gives" change. It runs
entirely on the phone, with no network and no data stored. It replaced the "Collect money" quick action on Home;
collecting money is still done from a customer's page in Khata.

## Opening animation

The native splash shows the icon on cream. `IntroSplash` (mounted in the root layout) takes over at the same
size: the awning lifts and settles, the ₹ pops, the icon moves up, then "Yapaaram" and "Your shop, in your
pocket" rise in. It takes about 2.7 s (build-up plus a short pause) while sign-in is checked underneath, waits on the last frame if loading
is slower, fades out in 0.45 s, can be skipped with a tap, and stays still when the phone's "remove
animations" setting is on. It plays once per launch (not when switching back to the app).

## Buying prices (Add product, Add stock, Fix buying prices)

- **Add product:** "Buying price per piece/kg/litre (what you paid)" sits under "In stock right now" and is
  required once a quantity is entered: more than ₹0 and not above the selling price. A live line shows the margin
  ("You make ₹1.50 on 1 piece (15%)"). The same screen also sets:
  - **Low-stock reminder** (`minStockLevel`, base unit, optional), so the product shows in Low stock.
  - **Expiry date** switch (`trackExpiry`, only at creation; switching it on later is not offered because existing
    untracked stock would have no batch). With opening stock, the expiry date (YYYY-MM-DD, not in the past) is
    required and the server names the batch `EXP-<date>`.
  - **Barcode already used:** while typing or after a scan, `GET /products/by-barcode/:code` is checked; if another
    product has it, a red line names that product (tap to open it) and Save is refused. The server checks again.
- **Add stock:** the reason "New stock arrived" comes first and needs the buying price, pre-filled with the last
  one paid (in the chosen unit) so it only needs confirming. "Found stock" and "Count correction" may leave it
  empty (the average cost is used). Deliveries entered here never count as profit.
- **Fix buying prices** (More → Shop, needs `stock.adjust` and `report.inventory`): products with no buying price,
  or all products, each with a price box and Save. It corrects the cost of the stock on the shelf only (quantity
  unchanged, logged), and shows how many are done.

## Fast billing (New bill, Add items)

- **Sold most often:** a row of big buttons with the branch's top 12 products of the last 30 days
  (`GET /sales/quick-items`, `sale.create`, ranked by how many completed bills they were on; inactive products are
  left out). It sits on the phone's New bill screen under "Add item by name", and on Add items (and the desktop
  product list) while nothing is typed and no category is chosen. One tap puts a packet on the bill; a loose or
  unpriced item opens its quantity picker. Items already on the bill show their quantity. Hidden for a new shop
  or with no connection.
- **Same as last time:** when a customer is chosen and the bill is empty, a card shows their latest completed bill
  in this branch (`GET /sales/quick-items/last-bill?customerId=`) and adds all of it with one tap. Lines of the same
  product are joined; products no longer sold are left out. Today's prices apply, because the bill is priced again
  by the server (preview and checkout), never from the old bill.

## Sort & filter (Stock, Khata, Suppliers, Purchases, Expenses, Cashbook, Collections, Invoices, Supplier payments, Stock history)

> Stock: category, stock level and product status take several choices at once (a product matching any chosen option is listed); sort also offers first added to last, last added to first, and recently / long ago modified. Khata adds the same two modified sorts.

One pattern on every list, like a shopping or files app (`src/components/Filters.tsx`, rules in
`src/utils/filters.ts`):

- Under the search box, a **Sort & filter** button (it turns dark and shows the count when filters are on) and one
  chip per active filter; tapping a chip's × removes just that filter. A sort that is not the normal order also
  shows as a chip ("Sort: Owes most").
- The button opens a bottom sheet with every option: **Sort by** first, then each filter as one-tap choices, date
  filters (Today, Yesterday, Last 7 / 30 days, This month, Last month, or two typed dates), and amount boxes.
  Nothing changes until **Show results**; **Clear all** resets the filters but keeps the sort.
- Date choices are India-calendar days, sent as `from`/`to`.

| Screen            | Sort                                     | Filters                                                                                |
| ----------------- | ---------------------------------------- | -------------------------------------------------------------------------------------- |
| Stock             | Name A–Z / Z–A, least / most stock first | Stock level (low, out of stock, in stock, expiring in 30 days), category, status       |
| Khata             | Name, owes most / least, new / old       | Balance (owe money, paid ahead, all clear), owes at least ₹, active / switched off     |
| Suppliers         | Name, I owe most / least, new / old      | I owe money, active / switched off                                                     |
| Purchases         | (newest first)                           | Status, still to pay, purchase date; plus a search box (purchase or supplier bill no)  |
| Expenses          | (newest first)                           | Date, category, paid by, hide cancelled                                                |
| Cashbook          | (newest first)                           | Date, type of entry, money by (the totals card follows the filters)                    |
| Collections       | (newest first)                           | Date, status, paid by                                                                  |
| Invoices          | (newest first)                           | Date, type (GST, bill of supply, plain), status (issued / cancelled); search by number |
| Supplier payments | (newest first)                           | Date, supplier, paid by                                                                |
| Stock history     | (newest first)                           | Date, movement type; one product when opened from a product's "See all movements"      |

Stock keeps its category picture chips as a shortcut (the same filter as in the sheet). The Home "Low stock" tile
opens Stock already filtered to low stock (`?level=low`). Khata's offline list applies the same filters to the
customers saved on the phone.

## Phones (More → Team → Phones)

Shows the phones signed in to the shop (`GET /devices`, `employee.read`): name, who uses it, last used, app version,
with a "This phone" badge (matched on the id the phone registered with) and a **Blocked** section. With
`employee.manage` (owner by default) each active phone has **Block** (`POST /devices/:id/revoke`: signs everyone out
on it at once and it cannot sign in again) and **Free it** (`/release`: a different person can use it as a new
phone), and each blocked phone has **Unblock** (`/restore`). Every action asks first, with a stronger warning when it
is the phone in your hand. It is shown even when an owner has hidden the staff options, because a lost phone matters
to a shop run alone. The server rules (cross-shop 404, cashier 403, release needs unblock first) are in
`identity.int-spec.ts`.

## Home (phone)

Top to bottom (`app/(tabs)/index.tsx`, parts in `src/components/HomeParts.tsx`, words and shapes in `src/utils/home.ts`):

- **Sales card** (whole card opens Reports): today's sales, a yellow "↑ 12% vs same time yesterday" chip, a line such as
  "A good day", and a picture that follows the day: shop front (no bills yet), shopkeeper (quiet), basket (steady),
  rising chart (good), tick with confetti (record). Under it Profit, Bills and Cash today for roles that may see
  them. Roles without money see "Bills today" and the same picture, judged on bill counts.
- **New bill** (big, yellow; "Continue bill · N items" when one is open) with a Scan button, then Product, Customer
  and Calculator for roles that may use them.
- **Last 7 days** bars (today in yellow) for roles with `report.sales`.
- **Needs attention**: only rows with something to do, in this order: "N products have no buying price" (red, opens
  Fix buying prices), low stock (opens Stock on Low stock), expiring (opens Stock on Expiring in 30 days). With
  nothing to do it is one "All good today" line; a role that may see none of these sees no section.
- **To collect / To pay** cards (amounts with the number of people; counts only for roles without money).
- **Recent bills**: the last 5, each with pictures of what was sold (from the product category, "+N" for more
  lines), who it was for, the bill number and time, the total and a Cash / UPI / Khata tag; a tap opens the bill.
- The tablet and desktop Home keeps its own compact layout; it gains the "Buying price missing" row and the Low stock
  and Expiring links open the filtered Stock list.

## Registers and pack sizes (issues #9, #10, #12, #13)

- **Invoice register** (More → Invoices, `sale.read`): every invoice of the branch, cancelled ones marked. Tap one to
  open its bill and share the PDF.
- **Supplier payments** (More, `supplier.read`; Reverse needs `supplier.payment`): see "Supplier payments" in
  `PROCUREMENT_WORKFLOW.md`.
- **Stock history** (Stock tab → "Stock history", More, or a product's "See all movements"; `stock.read`): every
  movement with quantity, who, when and why, paged. The "Stock is worth (at cost)" card is the same
  `/inventory/valuation` total as the Stock report and only shows for `report.inventory`; the server also strips
  cost from movements for other roles.
- **Pack sizes** (product page, `product.manage`): add, resize, remove (refused while a price or barcode uses it),
  bought / sold flags, and for a sold pack its selling price and an optional barcode. While typing a price the
  screen warns if it is below the buying cost of that many base units (only for roles that see cost). On the bill, a
  product that is also sold in a pack (`hasSalePacks` on product list rows and "Sold most often") opens the picker
  instead of adding one base unit, so the cashier picks loose or the pack; the server prices the pack.

## Food counter (issue #39, FOOD.md)

Shown only when the shop type is Food counter.

| Screen                                                      | What it does                                                                                                                                                                                                                                         |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| More → Food counter → Menu (`/menu`; desktop: Sales → Menu) | Every dish by group with its price and a Sold out switch (`menu.availability`). An empty menu offers ready-made templates (Chaat & pav bhaji stall, 24 dishes) that create their own groups. Tapping a dish opens its product page to change prices. |
| Add a dish (`/menu-item-new`)                               | Name, group, or a new group typed in, veg or non-veg, price, and an optional plate price with pieces per plate.                                                                                                                                      |
| Product page of a dish                                      | Prices only: no stock card or stock buttons.                                                                                                                                                                                                         |
| New bill → Add items                                        | A sold-out dish shows "Sold out" and cannot be added.                                                                                                                                                                                                |

Offline search on the phone does not know about sold out yet; the server still refuses the bill (`ITEM_SOLD_OUT`).

## Food counter screens (Food F1 and F4)

Shown for shops of type `FOOD`. Pure rules live in `apps/mobile/src/food/order-logic.ts` (tests beside it).

| Screen                 | Route                                                                     | Who                               | Does                                                                                                                                                                                                                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Orders                 | `/food/orders` (the Khata tab becomes Orders for staff with `order.read`) | Counter, owner                    | tabs New · In kitchen · Ready · Unpaid; Accept, Cancel (with a reason), Served, Collect (Cash or UPI, makes the bill and opens it). Refreshes every 5 seconds with `GET /orders?since=`; a new pay-at-counter order beeps and vibrates while the screen is open. "Already accepted by Ravi" on the 409. |
| Kitchen                | `/food/kitchen`                                                           | Kitchen (KOT)                     | big cards, oldest first, no prices; Preparing then Ready; a new order rings and vibrates until its card is tapped; screen stays awake; red "Not connected" banner. Refreshes every 4 seconds. The Kitchen role lands here, and Counter lands on Orders.                                                 |
| Tables and QR codes    | `/food/tables`                                                            | `table.manage`                    | add, rename, QR code with Print (A6) and Share, New QR code (warns the old one stops working)                                                                                                                                                                                                           |
| Menu                   | `/food/menu`, `/food/item-new`                                            | `product.read` / `product.manage` | menu by group, sold-out switch, add item, starter menu                                                                                                                                                                                                                                                  |
| Taking orders / Closed | switch on Home                                                            | `table.manage`                    | `PUT /ordering/open`                                                                                                                                                                                                                                                                                    |

- A table's QR link exists on the phone only when the table is added or its code is renewed (the server keeps a
  hash). Print or share it then.
- Sound: `assets/sounds/new-order.wav` through `expo-audio`, asked to play in silent mode; vibration is the fallback.
  Check on the shop's phones that it is audible, and tell the shop to keep the volume up.
- New packages (pinned): `qrcode`, `expo-keep-awake`, `expo-audio`, `expo-print`.
- Push notifications for a backgrounded app are not built; they need `expo-notifications` and device tokens.
