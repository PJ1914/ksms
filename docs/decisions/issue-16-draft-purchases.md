# Issue #16: draft purchase and confirm

Decision: the app does not need a separate Confirm step. No code changes. `POST /purchases/:id/confirm` stays on the API for other clients.

## Findings

- The server creates every purchase as `DRAFT`, not confirmed (`apps/api/src/modules/procurement/purchases.service.ts:119`). With `receiveNow=true` it receives the goods in the same transaction (line 151), which moves the status on to `RECEIVED` or `PARTIALLY_RECEIVED`.
- The app does create drafts. `apps/mobile/app/purchase/new.tsx:74` shows "Save as a draft" when "receive now" is off. The detail screen (`apps/mobile/app/purchase/[id].tsx:43`, `:166`) treats `DRAFT` as an open order: it can be received or cancelled.
- Receiving does not need `CONFIRMED`. `receiveInTx` rejects only `CANCELLED` and `RECEIVED` (`purchases.service.ts:366-369`). So a draft is received directly.
- `confirm()` (`purchases.service.ts:272-296`) only flips `DRAFT` to `CONFIRMED` and writes an audit row. It moves no stock and posts no ledger entry. Its only effect is to lock the order against edits (`update` allows `DRAFT` only, line 163).
- The app has no purchase edit screen, so there is nothing for Confirm to lock. The "Waiting for goods" list filter (`apps/mobile/app/purchases.tsx:40`) matches `CONFIRMED` only. Drafts made in the app are not listed there. Use the "Draft" filter (line 39) for them.

## Consequence

A Confirm button would add a tap with no business effect. If an edit-draft screen is added later, add Confirm in the same change and make the "Waiting for goods" filter include `DRAFT`.
