# 0008 — Checkout API

- **Layer:** Backend
- **Status:** done
- **Depends on:** 0007, 0011

## Goal
Turn a validated cart into a confirmed Order with server-recomputed totals, a final stock re-check, and drop-phase enforcement. Done = `POST /api/checkout` returns an `Order` matching `SM_API.createCheckout`, and stock is decremented.

## Source refs

- [`../BACKEND.md`](../BACKEND.md) §2 (checkout row), §1 (`Order`, `DeliveryOption`), §3.1/3.2/3.3/3.4 (currency, shipping, drop, inventory), §3.7 (POPIA — no card storage).
- `SM_API.createCheckout`, `SM_CONFIG.api.checkout` — [`../designs/components/data.jsx`](../designs/components/data.jsx).
- `DELIVERY_OPTS`, multi-step flow — [`../designs/components/checkout.jsx`](../designs/components/checkout.jsx).
- Helpers `cartTotals`, `shippingFor`, `validateStock`, `isPurchasable` from 0011; checkout Zod schema.

## Contract / data

- `POST /api/checkout` `{ contact, ship, delivery, items }` → `Order` (`{ id: "SM-…", contact, ship, delivery, items, subtotal, shipping, total, status: "confirmed", createdAt }`).
- Server MUST: validate payload (Zod) → recompute `subtotal`/`shipping`/`total` from DB prices + the chosen `DELIVERY_OPTS` entry → re-validate every line's `Variant.stock` and `isPurchasable` → on success create the Order + OrderLines, **decrement stock** (transaction) → return the order. Reject (standard error shape) if any line is sold out / not purchasable / out of stock.
- Generate a human order id (`SM-` + number). **Never persist card data** — PayFast is a placeholder boundary (stub the gateway call; real integration is out of scope).

## Acceptance criteria

- [x] Valid checkout → `Order` with `status:"confirmed"`, correct recomputed totals, and stock decremented.
- [x] Client-sent totals/prices are ignored (recomputed).
- [x] A line that sold out mid-session is rejected; no partial order, no stock change (transactional).
- [x] Non-purchasable (soldout/upcoming) product rejected.
- [x] No card fields stored on the Order.

## Test / verify plan

- Vitest route tests: happy path (totals + stock decrement), stale-stock rejection (transaction rolls back), drop-phase rejection, total recompute ignoring client values.

## Out of scope

- Real PayFast integration + transactional email receipts (later; stubbed here). Cart-to-customer linking.
