# 0011 — Business rules & validation

- **Layer:** Backend
- **Status:** done
- **Depends on:** 0002

## Goal

Build the shared, reusable backend primitives every API endpoint depends on: money formatting, the shipping calculator, drop-phase + stock helpers, the standard error/response shape, and the Zod schemas for each request body. Done = a `lib/` module set that the endpoint specs import instead of re-implementing rules inline.

## Source refs

- [`../BACKEND.md`](../BACKEND.md) §3 (business rules) and §2 ("Server-side validation rules").
- `SM_CONFIG` values (`freeShipThreshold: 1500`, `flatShipping: 95`, currency/locale) — [`../designs/components/data.jsx`](../designs/components/data.jsx).
- `DELIVERY_OPTS` — [`../designs/components/checkout.jsx`](../designs/components/checkout.jsx).
- [`../CLAUDE.md`](../CLAUDE.md) — conventions (error shape, Zod).

## Contract / data

Create in `lib/`:

- `money.ts` — `formatZAR(n)` → `R{n.toLocaleString("en-ZA")}`; assert integers.
- `shipping.ts` — `shippingFor(subtotal, deliveryId)`: standard free at/above **1500** else **95**, express **180**, collect **0**; `cartTotals(lines, deliveryId)` → `{ subtotal, shipping, total }` recomputed from catalogue prices.
- `drops.ts` — `phaseFor(product, drop)` → `teaser | notify | live | soldout`; `isPurchasable(product, drop)` (rejects soldout/upcoming).
- `stock.ts` — `validateStock(line)` against `Variant.stock`; helper to decrement on order.
- `http.ts` — `ok(data, status?)` and `fail(code, message, status, details?)` returning the `{ error: { code, message, details? } }` shape.
- `schemas.ts` — Zod schemas: cart line op, checkout payload (`{ contact, ship, delivery, items }`), waitlist (`{ email, dropId?, productId? }`), newsletter (`{ email }`), auth (`{ email, password, name? }`), product query (`category, sort, maxPrice, inStock`).

All money is `Int` ZAR. **Never trust client-sent prices/totals** — recompute from the DB.

## Acceptance criteria

- [x] `formatZAR(1850) === "R1,850"`; rejects non-integers.
- [x] `shippingFor`: 1499→95, 1500→0, express→180, collect→0.
- [x] `phaseFor`/`isPurchasable` reject soldout + upcoming; allow live.
- [x] `cartTotals` recomputes from DB prices, ignoring client-sent amounts.
- [x] Standard error shape + Zod schemas exported and used by 0004–0010.

## Test / verify plan

- Unit-test each helper (Vitest): money formatting, shipping thresholds (1499/1500/edge), phase gates, totals recompute, stock validation, schema parse/fail.

## Out of scope

- The endpoints themselves (0004–0010) — they import these helpers.
