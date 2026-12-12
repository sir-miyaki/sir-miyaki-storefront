# 0019 — Journal

- **Layer:** Frontend
- **Status:** done
- **Depends on:** 0012, 0006

## Goal

Build `/journal` (editorial feed) and `/journal/:id` (article reader). Done = articles render from the journal API with category filtering, a featured split, and a reader with byline + related articles.

## Source refs

- [`../README.md`](../README.md) §Screens 9 (Journal & reader).
- [`../designs/components/journal.jsx`](../designs/components/journal.jsx) (JournalPage, ArticleCard, ArticleDetail).
- `SM_API.getArticles` + `GET /api/journal/:id` (0006); `SM_JOURNAL_CATEGORIES`. Skill: `port-design-component`.

## Contract / data

- Route `app/journal/page.tsx`: featured article split (`1.3fr | 1fr`) + category chips (Process/People/Culture/Drop 002) + 2-up article grid (thumb, title, category, author, date, read time).
- Route `app/journal/[id]/page.tsx`: hero, byline (author · date · read), body, "Keep reading" (3 related).
- Mobile: feature split stacks; grid → 1-up; horizontal cards stack image-over-text.

## Acceptance criteria

- [x] 5 articles render; featured article in the split; category chips filter.
- [x] Reader shows hero, byline, body, 3 related articles.
- [x] Verbatim copy; responsive 360/460/720px.

## Test / verify plan

- Component test: feed renders + filter narrows, featured present, reader renders body + related.
- Manual: feed + reader at each breakpoint.

## Out of scope

- Real fetch (0023). Comments/sharing.
