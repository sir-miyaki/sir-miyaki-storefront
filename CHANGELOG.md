# Changelog

All notable changes to the Kgosi storefront are listed here, newest first.
Every change lands on `develop` first, then goes from `develop` to `main`.

## Unreleased

### Mobile-friendly pass (2026-12-12)

- Product cards now link to their product page, so a tap on the home page or
  the Shop page opens the piece. Before, those cards linked to `#` and did
  nothing. A tap no longer swaps the photo first; mouse hover still does.
- Form fields are 16px on screens under 720px, so iPhones no longer zoom in
  when you tap an email, address or search box.
- Small phones (under 460px) get 20px side padding instead of 28px through a
  shared `--gutter` token; tablets and desktop keep 28px. The cart and checkout
  bottom bars bleed to the same edge.
- The page can no longer scroll sideways on a phone (`overflow-x: clip`, which
  keeps the sticky checkout and cart bars working).
- The newsletter email box can shrink so the Join button fits on narrow phones.
- The Shop filter drawer shows one "Filter" heading with the close button beside
  it, instead of the title twice.
- Checkout steps drop their 38px indent on small phones, giving the paired
  first/last name fields more room. From 460px up nothing changes.
- Large headings on the drop calendar, product page and order confirmation
  scale down on phones and reach their desktop size from about 720px.
- New tests: `__tests__/mobile-friendly.test.tsx`.
