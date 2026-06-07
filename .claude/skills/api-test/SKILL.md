---
name: api-test
description: >-
  The Sir Miyaki test pattern — Vitest route/handler tests against a seeded test
  database, asserting status + body shape + business-rule edge cases (sold-out
  size, sub/over R1500 shipping, drop-phase rejection, cart de-dupe, total
  recompute). Use when writing tests for any backend spec (0004–0011) or lib helper.
---

# API & rule tests

Use alongside `implement-endpoint`. Read the target spec's "Test / verify plan".

## Setup
- **Test DB**: point `DATABASE_URL` at a disposable Postgres (or a per-run schema); migrate + seed before the suite, reset between suites so tests are deterministic. Reuse `prisma/seed.ts`.
- Drive route handlers directly (import the `route.ts` GET/POST/...) or via a test request helper; assert on the `Response` status + parsed JSON.

## What to assert
- **Shape**: response matches the BACKEND.md §2 contract (fields + types; money as integers). Errors match `{ error: { code, message, details? } }` with the right status.
- **Business-rule edge cases** (the high-value tests):
  - Shipping at **1499 → 95** and **1500 → 0**; express 180; collect 0.
  - **Over-stock** add/qty rejected; **sold-out / non-live** product rejected.
  - **Cart de-dupe**: same `productId-size` increments qty, no second line.
  - **Total recompute**: client-sent prices/totals are ignored; server recomputes from DB.
  - **Checkout transaction**: stale-stock line rejects the whole order; stock decrement only on success.
  - **Auth**: bad password → generic 401; `/api/account` unauthenticated → 401; password hash never serialized.
  - **404s** for unknown product/article ids.
- **lib helpers** (spec 0011): unit-test `formatZAR`, `shippingFor`, `phaseFor`/`isPurchasable`, `cartTotals`, `validateStock`, and the Zod schemas (parse + reject).

## Verify
- `npm test` green; failing business-rule tests block the spec from `done`.

## Do not
- Hit external services (stub PayFast/email). Don't depend on test ordering or leak state between suites.
