# Changelog

All notable changes to the Kgosi storefront are listed here, newest first.
Every change lands on `develop` first, then goes from `develop` to `main`.

## Unreleased

### Shop search, categories, filters and grid / list (2026-12-12)

Browsing
- The shop (`/shop`) now has department links (All, Clothing, Footwear,
  Accessories) and, inside a department, product-type chips (T-Shirts,
  Hoodies & Knits, Jackets, Pants, Shorts, Sneakers, Hats & Caps, Bags).
- A search box narrows the products as you type. It looks at the name, the
  collection, the product type and the department.
- New filters: Size (only the sizes still in stock show) next to the existing
  Collection (was "Category"), Availability and Max price. There is no colour
  filter yet, because the products don't record a colour.
- Sort gains Newest, beside Featured, price low to high, price high to low and
  name.
- A grid / list switch. Phones now get a 2-up grid like most shops; the list
  view shows one product per row with a small photo.
- Filters, search, sort and layout live in the address
  (`?q=&category=&type=&collection=&avail=&size=&max=&sort=&view=`), so a
  filtered view can be shared as a link and the back button steps back through
  earlier filters.
- Accessibility: the result count is announced to screen readers, the chips and
  layout buttons say whether they're on, every control is at least 44px, and
  Escape closes the mobile filter drawer.
- Code: `lib/catalog.ts` (taxonomy and browse helpers), `app/shop/page.tsx`,
  `app/shop/FilterRail.tsx`, `app/shop/Collection.module.css`, and a `layout`
  option on `components/ui/ProductCard.tsx`.

Data
- Products gain a `type` and a `createdAt` (migration
  `20261212150000_shop_categories`). The migration also gives the nine existing
  demo products their types and dates, so staging and live pick them up without
  a re-seed.
- `GET /api/products` returns each product's type, added date and in-stock
  sizes, and takes `sort=newest`.
- Two demo products so the new departments aren't empty: Court Low Sneaker
  (UK 6 to UK 10) and Canvas Carry Tote (one size). The product page now shows a
  product's own sizes instead of always XS to XL.
- Free photos from Unsplash (Unsplash License): the sneaker by Jordan Hou, the
  tote by He's Her Lobster.

Tests
- New: `__tests__/catalog.test.ts`, plus shop browsing tests in
  `__tests__/collection-plp.test.tsx`, API tests for `sort=newest` and sizes,
  and seed tests for the two new products. Catalogue counts in older tests move
  from 9 products / 45 variants to 11 / 51.
- `vitest.setup.ts` resets the page address after each browser test so one
  test's filters can't leak into the next.

## 2026-12-12: passwords on kgosi.shop and staging

### Passwords on staging and the live store (2026-12-12)

- staging.kgosi.shop and kgosi.shop (with www) now ask for a user name and
  password before they show anything, while the store is still being built.
  It is Traefik basic auth on each site's HTTPS router, added by a new
  override file, `deploy/docker-compose.locked.yml`.
- Each site has its own login: staging from the secret `STAGING_PASSWORD`
  (user `STAGING_USER`, default `kgosi`), the live store from the secret
  `PROD_SITE_PASSWORD` (user `PROD_USER`, default `kgosi-live`). The workflow
  turns the password into a hash at deploy time; neither is stored in the
  repository. Until a site's secret exists, it is locked with a throwaway
  password.
- The live store stays locked until the variable `PROD_LOCKED` is set to
  `false`. While locked, it also asks search engines to stay out (new
  `SITE_PRIVATE` setting: `robots.txt` disallows everything and pages carry
  `noindex, nofollow`), as staging always does.
- The deploy smoke test now checks that a locked site refuses visitors without
  the password and opens with it.

## 2026-12-12: first release from develop to kgosi.shop

Everything below went live on kgosi.shop together. The staging banner and
staging deploy only switch on for the staging stack (`APP_ENV=staging`).

### Staging site (2026-12-12)

- Every push to `develop` now deploys a separate staging copy of the store to
  staging.kgosi.shop, on the same VPS. It has its own folder
  (`/docker/kgosi-staging`), compose project, Postgres database and volume,
  secrets and HTTPS route, so it never touches the live store or its data.
  Pushes to `main` still deploy kgosi.shop as before.
- Staging shows a yellow banner on every page: "Test site, not live. Orders are
  not real and nothing is charged." It appears only when `APP_ENV=staging`,
  which only the staging stack sets (`components/shell/StagingBanner.tsx`,
  `lib/env.ts`).
- Staging asks search engines to stay out: a new `robots.txt` (`app/robots.ts`)
  disallows everything on staging and allows crawlers on production, and every
  staging page carries `noindex, nofollow`.
- Images built from `develop` get the moving tag `staging`; only `main` moves
  `latest`.
- The compose file takes `STACK_NAME` (default `sir-miyaki`, so production keeps
  its project, volume and Traefik router names) and `APP_ENV`.
- New repository settings: `STAGING_DOMAIN`, `STAGING_STORE_BRAND`,
  `STAGING_POSTGRES_PASSWORD`, `STAGING_AUTH_SECRET`.
- New tests: `__tests__/staging.test.tsx`.

### Demo content pass (2026-12-12)

Wording
- The Kgosi store no longer shows Sir Miyaki by name. Page descriptions
  (journal, drops, search, wishlist, about), the about page manifesto, the
  lookbook production credit, the policy pages, the contact email
  (hello@kgosi.shop) and the stockists' online row now follow the active
  brand. A new `brandCopy()` helper in `lib/brand.ts` does the swap. With no
  `STORE_BRAND` set, Sir Miyaki copy is unchanged.

Photos
- Three demo products showed the wrong item. Each now has matching photos,
  in `prisma/seed.ts` and the mock catalogue in `lib/sm-api.ts`:
  - Ronin Cargo Pant: was chinos, now cargo pants.
  - Static Crew Knit: was a tee, now a crew-neck knit.
  - Grid Beanie: was a rail of tees, now a beanie.
- Product pages can show extra demo photos after the main and hover photo
  (`lib/demo-gallery.ts`). The knit and the beanie get one more each.
- A data-only migration (`20261212120000_demo_photo_swap`) updates the live
  catalogue on the next deploy. It changes a row only while it still holds the
  old demo photo, so an owner's own photo is never overwritten.
- Sources, all free to use under the Unsplash License
  (https://unsplash.com/license):
  - Cargo pant: sammy swae, https://unsplash.com/photos/OIjxUaEU-qg ;
    Miguel Carraça, https://unsplash.com/photos/5NPdRwt7BsQ
  - Crew knit: Yuliia Pakhomova, https://unsplash.com/photos/g3AwbdZut70 ;
    Valna Studio, https://unsplash.com/photos/mU88MlEFcoU ;
    Meg MacDonald, https://unsplash.com/photos/9cxiJMMUJZ4
  - Beanie: charlesdeluvio, https://unsplash.com/photos/kVg2DQTAK7c ;
    Patrick Tomasso, https://unsplash.com/photos/6emL3nplOD4 ;
    Salah Regouane, https://unsplash.com/photos/02EfS5OzzP0

Runway video
- New "In motion" band on the home page with a short runway loop, between
  the manifesto and the product grid. "Watch the film" in the hero now scrolls
  to it.
- It is a muted, looping, inline MP4 with a poster, not a GIF, so it costs far
  less data. It loads only when it scrolls near the screen, pauses when it
  leaves, and has a Pause button. Visitors with reduced motion or data saver
  switched on see the still poster instead (`components/ui/RunwayLoop.tsx`).
- Source: "Fashion Model Walking in the Runway" by cottonbro studio on Pexels,
  free under the Pexels License (https://www.pexels.com/license/):
  https://www.pexels.com/video/fashion-model-walking-in-the-runway-9512048/
- The clip is linked from Pexels (506x960 copy first, full-size file as a
  fallback). Self-hosting a small copy later would make it load faster.
- New tests: `__tests__/demo-content.test.tsx`.

CI
- Pull requests into `develop` now run the same tests and image build as
  pull requests into `main`. Nothing is pushed or deployed from them.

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
