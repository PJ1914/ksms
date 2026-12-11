# Ordering (food counter)

The server side of QR ordering (Food F2, #40). Built on the menu items of [FOOD.md](FOOD.md). Module:
`apps/api/src/modules/ordering`. It may import Sales and Audit only.

## Flow

```
COUNTER order: AWAITING_ACCEPT -> IN_KITCHEN -> PREPARING -> READY -> SERVED
ONLINE  order: AWAITING_PAYMENT -> (paid, F6) IN_KITCHEN -> PREPARING -> READY -> SERVED
either:        CANCELLED (until READY, if unpaid)      ONLINE unpaid after 15 min: EXPIRED
```

Payment is a separate state: `UNPAID`, `PAID`, `REFUNDED`. A counter order can be `SERVED` and still `UNPAID`.
Each step is one conditional `UPDATE ... WHERE state = <previous>`, so two phones cannot both win.

## API

Public (no login, `@Public()`, 60 requests a minute per IP):

| Method and path                    | Does                                                                                                |
| ---------------------------------- | --------------------------------------------------------------------------------------------------- |
| `GET /public/menu/{tableToken}`    | shop name, table, `open`, groups with items and options                                             |
| `POST /public/orders/{tableToken}` | places an order; `Idempotency-Key` required; returns `orderNumber`, `statusToken`, `total`, `state` |
| `GET /public/orders/{statusToken}` | the customer's status page                                                                          |

Staff (branch header required):

| Method and path                          | Permission                                 | Does                                                                                               |
| ---------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `GET /orders?state=&since=`              | `order.read`                               | today's orders, or changes after `since`                                                           |
| `POST /orders/{id}/accept`               | `order.accept`                             | AWAITING_ACCEPT to IN_KITCHEN; the loser of a race gets 409 `ORDER_ALREADY_ACCEPTED` with the name |
| `POST /orders/{id}/cancel`               | `order.cancel`                             | body `{reason}`; paid orders are refused (refund is F6)                                            |
| `GET /kitchen/orders?since=`             | `kot.read`                                 | orders to cook; no prices, no customer details                                                     |
| `POST /orders/{id}/status`               | `kot.update`; SERVED needs `order.collect` | PREPARING, READY or SERVED, one step at a time                                                     |
| `POST /orders/{id}/pay`                  | `order.collect` and `sale.create`          | creates the bill; `Idempotency-Key` required                                                       |
| `GET/POST /tables`, `PATCH /tables/{id}` | `table.manage`                             | manage tables; the QR link is returned on create only                                              |
| `POST /tables/{id}/rotate-token`         | `table.manage`                             | new link; the old one answers 404 at once                                                          |
| `GET/PUT /ordering/open`                 | `table.manage`                             | open / closed switch                                                                               |

QR link: `{PUBLIC_SITE_URL}/m/{tableToken}`. Because only a hash is stored, a link cannot be shown again later: print
it when the table is created, or rotate to get a new one.

## Security

- Table tokens are 128 random bits (base64url); only the SHA-256 hash is stored.
- Status tokens are 256 bits, an HMAC of the order id with the server secret. They are never stored in plain form,
  so a replayed order request rebuilds the same token and the idempotency table never holds one.
- A wrong, rotated or malformed token is a plain 404. A dish from another shop is "not on the menu".
- The request has no price, total, name-of-dish or availability field. Prices come from the shop's menu.
- Limits: 60 public requests a minute per IP; 5 orders per table per 10 minutes (429); 30 lines and 50 of one item
  per order.
- The shop is closed when the owner's switch is off or its subscription is EXPIRED or LOCKED.
- Phone numbers and tokens are not logged. The audit log records accept, cancel, pay, pay online, table create,
  update and rotate, and open / closed.
- CORS: `PUBLIC_MENU_ORIGINS` is allowed on `/public/*` only.

## Decisions

- **Pay.** `SalesService.checkout` runs its own transaction, so the bill and the link to the order are two steps,
  not one. The bill uses the order's stored `pay_key` as its idempotency key, so any retry (same or a new
  `Idempotency-Key`) returns the same bill and cannot make a second one; the link step is then repeated safely.
- **Online orders have no staff user.** They are billed in the name of the shop's Owner account, as `UPI`, with the
  payment reference starting `ONLINE:`.
- **Price change between order and pay.** The bill is priced again by Sales. If the total no longer matches the
  order, the payment is refused instead of putting the difference on credit.
- **F6 hook.** `OrderingService.markPaidOnline(orderId, paymentRef)` bills the order and moves it to IN_KITCHEN.
- **Expiry** is applied when orders are read; there is no timer.
- **Order numbers** restart each India calendar day per branch.

## The customer website (Food F3)

`apps/menu` is a small React app served at `/m/` on the main site (`scripts/build-site.mjs` copies it to `site/m`).

- `/m/{tableToken}` is the menu and cart; `/m/o/{statusToken}` is the order status page. One page serves both
  (`render.yaml` rewrites `/m/*`).
- Build settings: `VITE_API_URL` (the API's https URL ending in `/api/v1`) and `VITE_ONLINE_PAY` (`true` once Food F6
  is ready; it shows the Pay now button). On the API side set `PUBLIC_MENU_ORIGINS` to this site's origin and
  `PUBLIC_SITE_URL` to this site's address, so table QR links read `{site}/m/{token}`.
- The cart lives in `sessionStorage` under a fixed key. It holds no token. Each order gets one Idempotency-Key,
  kept in a ref so a double tap sends the same key once; any change to the cart makes a new key.
- The status page polls every 5 seconds and stops at SERVED, CANCELLED or EXPIRED.
- Security: a strict Content-Security-Policy in the page (scripts and styles from the site only, `connect-src` only
  the API origin), no third-party scripts, no analytics, `no-referrer`, `noindex`. The token appears only in the URL
  path.
- Size: about 86 KB of JavaScript, gzipped.
