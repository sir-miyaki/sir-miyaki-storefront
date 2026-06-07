---
name: seed-database
description: >-
  Port the prototype's mock arrays (SM_PRODUCTS, SM_CATALOGUE, SM_SIZES,
  SM_DROPS, SM_ARTICLES, DELIVERY_OPTS, SM_POLICIES) into an idempotent
  prisma/seed.ts, reshaping flat sizes into per-variant stock. Use for spec 0003
  (seed data) or whenever the dev database needs the catalogue refreshed.
---

# Seed the database

Drives spec [`0003`](../../../specs/0003-seed-data.md). **Port real data — never invent it.** Reshaping rules: [`BACKEND.md §4`](../../../BACKEND.md).

## Where the data lives
- Products: `SM_PRODUCTS` (6) in [`designs/components/storefront.jsx`](../../../designs/components/storefront.jsx) + `SM_CATALOGUE` (+3) in [`designs/components/collection.jsx`](../../../designs/components/collection.jsx) = 9 (p1–p9).
- Sizes: `SM_SIZES` in [`storefront.jsx`](../../../designs/components/storefront.jsx).
- Drops: `SM_DROPS` (3) in [`designs/components/drops.jsx`](../../../designs/components/drops.jsx).
- Articles: `SM_ARTICLES` (5) in [`designs/components/journal.jsx`](../../../designs/components/journal.jsx).
- Delivery: `DELIVERY_OPTS` in [`designs/components/checkout.jsx`](../../../designs/components/checkout.jsx).
- Policies: `SM_POLICIES` in [`designs/components/legal.jsx`](../../../designs/components/legal.jsx).

## Steps
1. Insert the 3 Drops first, then the 9 Products; link `dropId` for drop-gated pieces (via `collection`/`cat`).
2. For each product, create **Variants** from `SM_SIZES` (flat sizes → per-variant `stock`). A product with all sizes 0 → `soldOut: true`. Preserve the prototype's low-stock + sold-out states (e.g. p4 sold out; p1/p6/p9 low stock).
3. Insert the 5 Articles (add a `body` placeholder where only an excerpt exists; keep titles/authors/dates verbatim).
4. Make delivery options + policies available where 0008/0022 read them.
5. Optionally seed demo Customer "Mia Park" with sample orders/addresses for account dev.
6. **Idempotent**: upsert by id (or clear-then-insert) so re-running is safe.

## Verify
- `npm run db:seed` twice → no duplicates. In `prisma studio`: 9 products with variants, d002 live, p4 sold out.

## Do not
- Invent products/copy. Don't break idempotency. Don't replace Unsplash URLs (kept for dev).
