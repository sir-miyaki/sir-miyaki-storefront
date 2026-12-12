# 0003 — Seed data

- **Layer:** Foundation
- **Status:** done
- **Depends on:** 0002

## Goal

Populate a dev database with the prototype's full mock catalogue so every API and screen has real data to render. Done = `npm run db:seed` fills all tables idempotently from the arrays the prototype already ships.

## Source refs

Port these arrays (do not invent data — copy + reshape):

- `SM_PRODUCTS` (6) — [`../designs/components/storefront.jsx`](../designs/components/storefront.jsx) and `SM_CATALOGUE` (+3, total 9 = p1–p9) — [`../designs/components/collection.jsx`](../designs/components/collection.jsx).
- `SM_SIZES` (XS–XL with stock) — [`../designs/components/storefront.jsx`](../designs/components/storefront.jsx).
- `SM_DROPS` (3: d001 soldout, d002 live, d003 upcoming) — [`../designs/components/drops.jsx`](../designs/components/drops.jsx).
- `SM_ARTICLES` (5: j1–j5) — [`../designs/components/journal.jsx`](../designs/components/journal.jsx).
- `DELIVERY_OPTS` — [`../designs/components/checkout.jsx`](../designs/components/checkout.jsx).
- `SM_POLICIES` — [`../designs/components/legal.jsx`](../designs/components/legal.jsx).
- Reshaping rules: [`../BACKEND.md`](../BACKEND.md) §4.
- Skill: `seed-database`.

## Contract / data

Write `prisma/seed.ts` that:

- Inserts the 3 Drops, then the 9 Products (link `dropId` for drop-gated pieces via their `collection`/`cat`).
- For each product, create **Variants** from `SM_SIZES` (flat sizes → per-variant `stock`); a product with all sizes 0 → `soldOut: true`.
- Inserts the 5 Articles (add a `body` placeholder where the prototype only had an excerpt; keep titles/authors/dates verbatim).
- Stores `DELIVERY_OPTS` wherever the checkout reads them (config table or constant — match what 0008 expects).
- Optionally seeds `SM_POLICIES` for the legal pages (0022) and one demo Customer ("Mia Park") with sample orders/addresses for account dev (0020).
- Is **idempotent** (upsert by id / clear-then-insert) so re-running is safe.

## Acceptance criteria

- [x] 9 products, each with size variants; sold-out + low-stock states match the prototype.
- [x] 3 drops with correct statuses (d001 soldout, d002 live, d003 upcoming + `target`).
- [x] 5 articles seeded.
- [x] Delivery options + policies available to later specs.
- [x] `npm run db:seed` is idempotent (safe to re-run).

## Test / verify plan

- Run `npm run db:seed` twice; row counts stay correct (no duplicates).
- Spot-check in `prisma studio`: p4 (Cell Division Jacket) is sold out; p1/p6/p9 have low stock; d002 is live.

## Out of scope

- Any API/UI. Replacing Unsplash imagery (kept as-is for dev).
