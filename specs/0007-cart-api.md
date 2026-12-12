# 0007 — Cart API

- **Layer:** Backend
- **Status:** done
- **Depends on:** 0003, 0011

## Goal
Provide a server-side cart with authoritative totals, de-dupe, and stock validation so the cart page/drawer and checkout never trust client math. Done = the four cart operations return `{ lines, subtotal, shipping, total }` recomputed from the catalogue.

## Source refs

- [`../BACKEND.md`](../BACKEND.md) §2 (cart row), §1 (`CartLine`), §3.2/3.4/3.6 (shipping, inventory, de-dupe).
- `SM_CONFIG.api.cart` — [`../designs/components/data.jsx`](../designs/components/data.jsx).
- Cart behavior in [`../designs/components/conversion.jsx`](../designs/components/conversion.jsx) + [`../designs/components/pdp.jsx`](../designs/components/pdp.jsx) (CartDrawer).
- Helpers `cartTotals`, `shippingFor`, `validateStock` from 0011.

## Contract / data
A cart keyed to a session (cookie-based cart id; no login required). Endpoints at `app/api/cart/route.ts` + `app/api/cart/[lineId]/route.ts`:

- `GET /api/cart` → `{ lines, subtotal, shipping, total }`.
- `POST /api/cart` `{ productId, size, qty }` → adds; **de-dupes** on `productId + "-" + size` (increments qty). Rejects if variant stock insufficient or product not purchasable (drop phase).
- `PATCH /api/cart/:lineId` `{ qty }` → updates qty (re-checks stock).
- `DELETE /api/cart/:lineId` → removes the line.
- Every response **recomputes** subtotal/shipping/total server-side from current catalogue prices (line key = `productId-size`). Default delivery = standard for the shipping figure (cart shows free-ship progress toward R1500).

## Acceptance criteria

- [x] Add → line appears; adding same product+size increments qty (no duplicate line).
- [x] Totals recomputed server-side; client-sent prices ignored.
- [x] Stock enforced on add + qty bump; over-stock rejected with the standard error shape.
- [x] Sold-out / non-live product rejected on add.
- [x] PATCH/DELETE update totals; shipping reflects R1500 threshold.

## Test / verify plan

- Vitest route tests: add+dedupe, over-stock rejection, sold-out rejection, qty patch, delete, shipping crossing 1500.

## Out of scope

- Order creation (0008). Persisting carts to a logged-in customer (session cookie is enough).
