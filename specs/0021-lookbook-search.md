# 0021 — Lookbook & search

- **Layer:** Frontend
- **Status:** done
- **Depends on:** 0012, 0004

## Goal
Build `/lookbook` (editorial masonry with "Shop this look") and the spotlight-style search overlay (queries product name + collection). Done = the lookbook renders and search returns matching products from anywhere in the app.

## Source refs

- [`../README.md`](../README.md) §Screens 8 (Lookbook) + 12 (Search overlay).
- [`../designs/components/lookbook.jsx`](../designs/components/lookbook.jsx) (LookbookPage) and SearchOverlay in [`../designs/components/conversion.jsx`](../designs/components/conversion.jsx).
- `SM_API.getProducts`; search matches name + collection case-insensitively (per BACKEND.md §3.8). Skill: `port-design-component`.

## Contract / data

- Route `app/lookbook/page.tsx`: full-bleed opener ("Shadow Cell") → editorial masonry of look tiles → "Shop this look" CTAs.
- Search overlay (global, triggered from the header search icon): spotlight overlay, suggestion chips, results list (thumb + name + price) filtered by name + collection. Mounts at the app shell level so it's reachable on every screen.
- Mobile: masonry → single column; overlay full-width.

## Acceptance criteria

- [x] Lookbook renders the opener + masonry with "Shop this look" links into PDP/PLP.
- [x] Search overlay opens from the header, matches name + collection (case-insensitive), shows results with price.
- [x] Verbatim copy; responsive 360/460/720px.

## Test / verify plan

- Component test: lookbook tiles render; search returns expected matches + empty state.
- Manual: overlay from header + lookbook at each breakpoint.

## Out of scope

- Server-side search index (BACKEND.md notes FTS/Meilisearch for prod). Real fetch (0023).
