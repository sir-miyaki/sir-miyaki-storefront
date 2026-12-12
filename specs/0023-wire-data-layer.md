# 0023 — Wire data layer (integration)

- **Layer:** Integration
- **Status:** done
- **Depends on:** 0013–0022 (all screens) + 0004–0010 (all backend endpoints)

## Goal
Connect the finished frontend to the live backend by replacing the `SM_API` mock bodies with real `fetch()` calls to the implemented endpoints — the seam's intended final step — and smoke-test the full shopper journey end-to-end. Done = every screen renders from the database with no mock data path remaining.

## Source refs

- The seam: `SM_API` + `SM_CONFIG.api` — [`../designs/components/data.jsx`](../designs/components/data.jsx) (note the commented `fetch()` examples already in each method).
- [`../BACKEND.md`](../BACKEND.md) §2 (endpoint↔`SM_API` mapping), §intro (the "swap each body with a fetch()" instruction).
- [`../CLAUDE.md`](../CLAUDE.md) — the integration contract section.
- All backend specs (0004–0010) for the live shapes; all screen specs (0013–0022) for the consumers.

## Contract / data

- Bring the data layer into the app (e.g. `lib/sm-api.ts` mirroring `SM_CONFIG`/`SM_API`) and replace each method body:
  - `getProducts({category,...})` → `GET /api/products?…`
  - `getProduct(id)` → `GET /api/products/:id`
  - `getArticles({category})` / article detail → `GET /api/journal[?category]` / `GET /api/journal/:id`
  - `getDrops()` → `GET /api/drops`
  - cart ops → `GET/POST/PATCH/DELETE /api/cart[/:lineId]`
  - `createCheckout(payload)` → `POST /api/checkout`
  - waitlist/newsletter/auth/account → their endpoints.
- **Signatures stay identical** so screens need no change. Add loading/error states where screens fetch. Remove the in-memory mock fallbacks once endpoints are confirmed.

## Acceptance criteria

- [x] Every `SM_API` method calls its real endpoint; no component imports mock arrays at runtime.
- [x] Home, PLP, PDP, cart, checkout→confirmation, drops, journal, account/auth, wishlist, lookbook/search, legal all render from the DB.
- [x] Loading + error states present on data-driven screens.
- [x] End-to-end shopper journey passes: browse → PDP → add to cart → checkout → confirmation, with server-authoritative totals + stock decrement.

## Test / verify plan

- An e2e smoke (or scripted integration test) of the full journey against a seeded DB.
- Manual: walk every route with the dev server + seeded Postgres; confirm no mock data and correct totals.
- Regression: the 0004–0010 API tests + 0012–0022 component tests still pass.

## Out of scope

- Real payment/email/analytics provider integrations (separate follow-up specs). Production deploy.
