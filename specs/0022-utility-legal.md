# 0022 — Utility & legal

- **Layer:** Frontend
- **Status:** done
- **Depends on:** 0012, 0010

## Goal

Build the utility/legal surfaces: policy pages, the POPIA cookie consent banner, about, contact, stockists, size guide, and a 404. Done = these routes render with the prototype's content and the cookie banner enforces opt-in consent.

## Source refs

- [`../README.md`](../README.md) §Screens 13 (Utility / legal).
- [`../designs/components/content.jsx`](../designs/components/content.jsx) (PolicyPage, CookieBanner, AboutPage, ContactPage, SizeGuide) and `SM_POLICIES` in [`../designs/components/legal.jsx`](../designs/components/legal.jsx).
- POPIA rules — [`../BACKEND.md`](../BACKEND.md) §3.7; newsletter capture (`POST /api/newsletter`) from 0010 for the contact/footer forms. Skill: `port-design-component`.

## Contract / data

- Routes: `app/policy/[slug]/page.tsx` (shipping|returns|faq|privacy|terms from `SM_POLICIES`), `app/about`, `app/contact`, `app/stockists`, `app/size-guide`, and a `not-found.tsx` (404).
- **CookieBanner** (mounted in the app shell): POPIA opt-in — Essential always on; Analytics/Marketing default **off**; persists consent; must not cover the hero's primary CTA on first paint.
- Contact form may post to the newsletter/contact endpoint; size guide is a measurements table.
- Mobile-first throughout.

## Acceptance criteria

- [x] All five policy slugs render from `SM_POLICIES`; unknown slug → 404.
- [x] About / contact / stockists / size guide render with verbatim copy.
- [x] Cookie banner defaults Analytics/Marketing off, persists choice, and clears the hero CTA on first paint.
- [x] 404 page present; responsive 360/460/720px.

## Test / verify plan

- Component test: policy slug routing + 404, cookie banner default-off + persistence.
- Manual: each utility page + banner at mobile/desktop.

## Out of scope

- Wiring analytics scripts behind consent (note as follow-up). Real fetch (0023).
