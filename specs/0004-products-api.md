# 0004 — Products API

- **Layer:** Backend
- **Status:** done
- **Depends on:** 0003, 0011

## Goal
Serve the catalogue so PLP/PDP/home can list and inspect products. Done = the two product endpoints return DB-backed data matching the `SM_API.getProducts`/`getProduct` shapes.

## Source refs

- [`../BACKEND.md`](../BACKEND.md) §2 (products rows), §1 (`Product`, `Variant`).
- `SM_API.getProducts`, `SM_API.getProduct`, `categoryOf`, `filterProducts` — [`../designs/components/data.jsx`](../designs/components/data.jsx).
- `SM_CONFIG.api.products` / `.product` paths.
- Skill: `implement-endpoint`. Shared helpers from 0011.

## Contract / data

- `GET /api/products?category=&sort=&maxPrice=&inStock=` → `Product[]`.
  - `category` filter mirrors `categoryOf`/`filterProducts` (`all|drop002|core|access`).
  - `sort` (featured/price/newest), `maxPrice`, `inStock` applied server-side.
- `GET /api/products/:id` → `Product` **with `variants[]`** (per-size stock); 404 if missing.
- Route handlers at `app/api/products/route.ts` and `app/api/products/[id]/route.ts`. Validate query with the 0011 product-query Zod schema.

## Acceptance criteria

- [x] List endpoint returns all 9 seeded products; category filter narrows correctly with counts consistent with `categoryOf`.
- [x] `sort`, `maxPrice`, `inStock` filters work server-side.
- [x] Detail endpoint includes `variants[]`; sold-out product (p4) reports `soldOut`/zero stock; 404 for unknown id.
- [x] Response shapes match BACKEND.md §1 (money as integers).

## Test / verify plan

- Vitest route tests: list (count=9), `?category=drop002` subset, `?maxPrice` boundary, `?inStock=true` excludes sold-out, detail with variants, 404 path.

## Out of scope

- Search (0021), cart/checkout. Pagination (full list is fine at this scale).
