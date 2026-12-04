# Medical shop guide (for the pharmacist and the owner)

## First day

1. **Licences & pharmacists** (More → Licences & pharmacists): add Form 20 / 21 (or 20B / 21B) with number and valid-until date, and the registered pharmacist. They print on every bill.
2. **Add medicines** (Medicines → + Medicine): brand, salt, strength, tablets per strip, barcode and schedule (OTC, G, H, H1, C, X). **Prices** are for one strip: the **MRP**, what **you sell at** (leave empty to sell at MRP; a lower price becomes the usual discount) and the **buying price**; the loose tablet price is worked out for you. If the medicine is already on your shelf, fill **In stock right now** as **full strips + loose tablets** with the batch and expiry, and it is saved with the medicine. GST, HSN, category and the low-stock alert are under **More details**. To add a whole list at once use **Import medicines** (paste from Excel or Google Sheets; names already in your shop are skipped).
3. **Receive stock** (Receive): choose the supplier, add each medicine with quantity, cost per strip, **MRP of one strip**, batch number, expiry as MM/YYYY and any **free** strips. Free strips enter stock at zero cost; you pay only for the bought ones.

## Managing stock

- **Medicines tab** (the same list as a kirana's Stock tab): search by brand, salt or barcode; **Sort & filter** for stock level, expiring in 3 months, category and status; stock shows as strips + loose (for example "5 STRIP + 3 TAB"). The **+** on a row adds stock. Scanning opens the medicine, or offers to add it when the barcode is new. With Low or Out of stock chosen, **Make an order list** appears.
- **Medicine page**: batches, stock history, **Edit** (salt, schedule, GST, HSN, alert level, category, barcodes, hide or delete), **Receive stock**, **Add stock**, **Remove stock** and **Count stock**. Add and Remove take **full strips + loose tablets** together; prices are per strip.
- **Count stock**: type what you counted on the shelf for each batch. Differences are saved as count corrections, so the history stays complete.
- **Expiry → Write off**: removes an expired batch from stock (or use **Return to supplier**).
- **Order list** (More): everything at or below its alert level, with a suggested quantity you can change, shared as text to your supplier.
- **Fix buying prices** and **Categories** are under More. **Receive stock** also takes a discount and GST per line, freight and notes.

## Billing

- The bill is the same counter screen a kirana uses: customer, **Sold most often**, the last bill of a regular customer, scan many strips in a row, discount on a line or the whole bill, Cash / UPI / Khata or split payment, and **Hold this bill**. The Bills tab shows today's bills and held bills.
- Search by **brand or salt** (for example "para") to see every brand, its stock, next expiry and MRP. **+** adds one strip; tap the name to sell loose tablets or choose a batch. A scanned barcode adds one strip.
- Each line on the bill shows its MRP and batch; the totals show what the customer **saves on MRP**.
- Sell as a **strip** or **loose tablets**. Stock stays exact at both levels (1 strip = 10 tablets).
- Price = share of the batch **MRP** (rounded down to the paisa) less the medicine's usual discount. It is never above MRP.
- Earliest expiry sells first. To sell a particular strip, choose its batch.
- If a sale needs two batches with different MRPs, it becomes two bill lines, one per batch.
- **Prescription medicines** (C, H, H1, X): a **Prescription needed** card appears on the bill; tap it for the doctor (doctors seen before are offered), patient name and address and the prescription date. Only people with the _Dispense_ permission can sell them.
- The invoice (print, PDF, share) carries the drug licences, the pharmacist, the patient and doctor, and batch, expiry and MRP on every medicine. Returns and cancelling work as for any bill.
- Without internet you can still **search** the saved medicine list; making the bill needs a connection.

## Registers and reports (Rule 65)

- **Registers**: Prescription, H1 and X for any date range, on screen and as PDF. Entries are never edited. A cancelled or returned bill adds a _reversal_ entry.
- **Expiry**: expired stock (with a "Return to supplier" button) and stock expiring in 1, 2, 3 or 6 months, valued at cost.
- **Reports**: batch-wise stock, sales by GST rate and HSN, purchase register with the supplier's licence number.
- Schedule X is **off** until the owner switches it on (Licences & pharmacists → Schedule X) and only people with the Schedule X permission can bill it.

## Owner tools

- **Check my books** compares bills, stock, money and khata. Run it in a quiet hour.
- **My plan** shows the end date; a banner appears on Home when it is close.
- The platform admin can move a shop between Kirana, General store and Medical in the admin panel.
