# 0014 — Collection (PLP)

- **Layer:** Frontend
- **Status:** done
- **Depends on:** 0012, 0004

## Goal
Build `/shop`: the full catalogue with the filter rail (category + availability + max-price + sort) and the product grid. Done = browsing + filtering works against product data, mobile-first.

## Source refs

- [`../README.md`](../README.md) §Screens 2 (Collection/PLP) — masthead, filter rail, ProductCard spec.
- [`../designs/components/collection.jsx`](../designs/components/collection.jsx) (CollectionPage, FilterBlock); `filterProducts`/`withCounts` from [`../designs/components/data.jsx`](../designs/components/data.jsx).
- `SM_API.getProducts`; atoms (ProductCard, FilterChips) from 0012. Skill: `port-design-component`.

## Contract / data

- Route `app/shop/page.tsx`: masthead ("Shop all — N pieces" / "The Collection") → `filter rail | product grid`.
- Filters: category (Drop 002 / Core / Accessories with live counts via `withCounts`), in-stock toggle, max-price slider (R0–3000), sort (Featured / Price / Newest). Logic mirrors `filterProducts`.
- Mobile: rail stacks above grid → filter button → bottom sheet/drawer; grid 1/2/3-up.

## Acceptance criteria

- [x] All 9 products render; category counts correct (match `withCounts`).
- [x] In-stock, max-price, sort all filter the visible grid.
- [x] ProductCard: hover-swap, status Tag, low-stock pill, ZAR price (strikethrough on sale).
- [x] Filter rail becomes a drawer/sheet on mobile; responsive 360/460/720px.

## Test / verify plan

- Component test: rendering 9 cards, category filter narrows + counts, max-price filter, sort order.
- Manual: filter interactions at each breakpoint.

## Out of scope

- PDP (0015). Server-driven filtering can stay client-side over the fetched list; real fetch in 0023.
