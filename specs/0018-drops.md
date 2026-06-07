# 0018 — Drops calendar

- **Layer:** Frontend
- **Status:** done
- **Depends on:** 0012, 0005, 0010

## Goal
Build `/drops`: the release calendar of alternating full-bleed chapter rows with per-drop status (upcoming/live/soldout) and "Notify me" capture. Done = drops render from the drops API with working countdowns and waitlist sign-up.

## Source refs

- [`../README.md`](../README.md) §Screens 7 (Drops).
- [`../designs/components/drops.jsx`](../designs/components/drops.jsx) (DropsPage, DropRow, STATUS_META).
- `SM_API.getDrops` (0005); `POST /api/waitlist` (0010); DropCountdown atom (0012). Skill: `port-design-component`.

## Contract / data

- Route `app/drops/page.tsx`: alternating `1fr | 1fr` chapter rows. Each shows status — **upcoming** (countdown to `target` + "Notify me" → waitlist), **live** ("Live now" + Shop), **soldout** ("Sold out · archived"). Numbered runs ("Numbered to 120").
- "Notify me" posts `{ email, dropId }` to the waitlist endpoint.
- Mobile: rows stack image-over-copy.

## Acceptance criteria

- [x] 3 drops render with correct status treatments; upcoming shows a live countdown.
- [x] "Notify me" captures an email to the waitlist API and confirms.
- [x] Numbered-run text + verbatim copy; responsive 360/460/720px.

## Test / verify plan

- Component test: status→treatment mapping, countdown on upcoming, notify→waitlist call.
- Manual: drops page at each breakpoint.

## Out of scope

- Lookbook (0021). Real fetch (0023).
