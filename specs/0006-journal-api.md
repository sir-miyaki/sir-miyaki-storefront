# 0006 — Journal API

- **Layer:** Backend
- **Status:** done
- **Depends on:** 0003, 0011

## Goal
Serve editorial content for the journal feed and article reader. Done = list + detail endpoints return DB articles in the `SM_API.getArticles` shape (plus full `body` on detail).

## Source refs

- [`../BACKEND.md`](../BACKEND.md) §2 (journal rows), §1 (`Article`).
- `SM_API.getArticles`, `SM_JOURNAL_CATEGORIES` — [`../designs/components/data.jsx`](../designs/components/data.jsx); `SM_ARTICLES` — [`../designs/components/journal.jsx`](../designs/components/journal.jsx).

## Contract / data

- `GET /api/journal?category=` → `Article[]` (category one of `All|Process|People|Culture|Drop 002`; `All`/empty returns all). Mirror `SM_API.getArticles` filtering.
- `GET /api/journal/:id` → `Article` with full `body`; 404 if missing.
- Route handlers at `app/api/journal/route.ts` and `app/api/journal/[id]/route.ts`.

## Acceptance criteria

- [x] List returns 5 seeded articles; category filter narrows correctly; the featured article carries `feature: true`.
- [x] Detail includes `body`, byline (`author`, `date`, `read`); 404 for unknown id.
- [x] Date stored ISO, returned in the prototype's display format (or ISO for the client to format — match what 0019 expects).

## Test / verify plan

- Vitest route tests: list count=5, `?category=Process` subset, featured flag present, detail with body, 404.

## Out of scope

- Related-article ranking (0019 can derive "keep reading" client-side or via a simple query).
