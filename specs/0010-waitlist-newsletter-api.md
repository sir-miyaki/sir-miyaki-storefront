# 0010 — Waitlist & newsletter API

- **Layer:** Backend
- **Status:** done
- **Depends on:** 0003, 0011

## Goal
Capture "Notify me" (drop/product waitlist) and footer newsletter sign-ups so the drops page, PDP teaser state, and footer have working endpoints. Done = both POSTs persist an entry and return `{ ok: true }`.

## Source refs

- [`../BACKEND.md`](../BACKEND.md) §2 (waitlist + newsletter rows), §1 (`WaitlistEntry`), §3.7 (POPIA).
- "Notify me" UX (drop-aware AddToCart `notify` phase) — [`../designs/components/commerce.jsx`](../designs/components/commerce.jsx), [`../designs/components/drops.jsx`](../designs/components/drops.jsx); footer "Join" — [`../designs/components/storefront.jsx`](../designs/components/storefront.jsx).
- Waitlist + newsletter Zod schemas from 0011.

## Contract / data

- `POST /api/waitlist` `{ email, dropId?, productId? }` → `{ ok: true }`; stores a `WaitlistEntry` (de-dupe on email+drop/product).
- `POST /api/newsletter` `{ email }` → `{ ok: true }`; stores a `Newsletter` entry (unique email; idempotent).
- Validate email with Zod; POPIA: store only the email + reference, nothing more.
- Handlers at `app/api/waitlist/route.ts`, `app/api/newsletter/route.ts`.

## Acceptance criteria

- [x] Valid waitlist POST persists an entry and returns `{ ok: true }`; duplicate (same email+ref) does not create a second row.
- [x] Valid newsletter POST persists a unique email idempotently.
- [x] Invalid email → standard validation error.

## Test / verify plan

- Vitest route tests: waitlist create + de-dupe, newsletter create + idempotent re-submit, invalid email rejected.

## Out of scope

- Actually sending notification emails (provider integration is later). Double opt-in.
