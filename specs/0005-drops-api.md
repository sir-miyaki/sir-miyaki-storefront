# 0005 — Drops API

- **Layer:** Backend
- **Status:** done
- **Depends on:** 0003, 0011

## Goal
Serve the drops calendar with computed phase + countdown target so the drops page and home hero render correctly. Done = `GET /api/drops` returns DB drops in the `SM_API.getDrops` shape.

## Source refs

- [`../BACKEND.md`](../BACKEND.md) §2 (drops row), §1 (`Drop`), §3.3 (drop lifecycle).
- `SM_API.getDrops` — [`../designs/components/data.jsx`](../designs/components/data.jsx); `SM_DROPS`, `STATUS_META` — [`../designs/components/drops.jsx`](../designs/components/drops.jsx).
- `phaseFor` from 0011.

## Contract / data

- `GET /api/drops` → `Drop[]` (`id, n, title, status, target?, window, pieces, blurb, image`).
- `target` returned as epoch ms for `upcoming` drops (countdown). Order: feature current `live` drop first or by chapter number — match the prototype's ordering in `drops.jsx`.
- Route handler at `app/api/drops/route.ts`.

## Acceptance criteria

- [x] Returns the 3 seeded drops with correct statuses (d001 soldout, d002 live, d003 upcoming).
- [x] `upcoming` drop includes a future `target` (epoch ms).
- [x] Shape matches BACKEND.md §1.

## Test / verify plan

- Vitest route test: 3 drops, statuses correct, d003 has a numeric future `target`.

## Out of scope

- Waitlist capture (0010). Enforcing numbered-run caps (`totalPieces`) — note only.
