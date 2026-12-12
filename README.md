# Handoff: Kgosi — Streetwear Storefront

## Overview

Kgosi is a **dark, cinematic-editorial e-commerce storefront** for a Johannesburg streetwear label that sells **numbered, limited "drops."** This package covers the full shopper journey: home → collection (PLP) → product (PDP) → cart → multi-step checkout → order confirmation, plus drops calendar, lookbook, journal (editorial), account, wishlist, search, and the legal/utility surfaces (policies, cookie consent).

The brand sells in **South African Rand (ZAR)**, ships within South Africa, and is built around a **drop model**: pieces are cut once, numbered, sold through, then archived — never restocked. That single business rule shapes most of the UI (countdowns, "notify me", "sold out", low-stock indicators).

## About the design files

The files in `design_files/` are **design references created in HTML/React (via in-browser Babel)** — prototypes that show the intended look, copy, and behavior. **They are not production code to ship directly.** The task is to **recreate these designs in your target codebase** (Next.js, Remix, Astro, SwiftUI, etc.) using its established patterns, component library, and data layer — or, if no app exists yet, to pick the most appropriate framework and implement them there.

The prototype's data layer was deliberately written as a **"backend seam"** (`design_files/components/data.jsx` → `SM_CONFIG` + `SM_API`): every screen reads products/articles/drops through async `SM_API.*` methods whose signatures already match a REST API. **`BACKEND.md` is the primary document for building the backend** — read it first.

## Fidelity

**High-fidelity (hifi).** Final colors, typography, spacing, radii, motion and copy are all decided and tokenized in `design_files/colors_and_type.css`. Recreate the UI faithfully against those tokens. The only non-final aspects are the **photography** (placeholder Unsplash URLs — license or replace) and the **mock catalogue data** (seed data, see `BACKEND.md`).

## Design system context

This storefront is **theme `base`** of a larger palette-agnostic design system ("Venus"). Every component reads only **semantic tokens** (`--primary`, `--bg-page`, `--fg-heading`, `--font-display`, `--radius-md`, etc.); the `base` theme block in `colors_and_type.css` re-defines those tokens (dark ink canvas, crimson "voltage" accent, Instrument Serif display, Archivo body, JetBrains Mono metadata, 2px radius). In your codebase, **mirror this token contract** so the storefront can be re-themed without touching components. Apply the theme by setting `data-theme="base"` on the app root.

---

## Mobile-first responsive approach (REQUIRED)

**Build mobile-first.** Author base styles for a ~360px phone, then layer breakpoints upward. The prototype's headings already use fluid `clamp()` and the live `index.html` ships a responsive layer (a media block in the `<head>`); the spec below is the canonical contract to re-implement.

### Breakpoints

| Token | Range | Layout intent |
| --- | --- | --- |
| **Phone** | `< 460px` | Single column everything. One product per row (full-bleed imagery). |
| **Tablet** | `460–720px` | Product/article grids 2-up. All asymmetric splits still stacked. |
| **Desktop** | `> 720px` | Full multi-column layouts as designed (3–4-up grids, side-by-side splits). |

### Per-surface responsive behavior

- **Header** — Desktop: `[nav links] · [logo centered] · [search · wishlist · account · cart]`, 64px tall. **Mobile (≤720px):** the bar wraps — row 1 is `[logo] … [icon cluster right-aligned]`, row 2 is the nav links as a **horizontally-scrollable strip** (centered, hidden scrollbar). Icon hit targets stay 40px. In a production build, prefer a **hamburger → slide-in drawer** for the nav on phones (the prototype's scroll-strip is the minimum bar).
- **Hero** — content (`max 620px`) and the countdown card are flex siblings with `flex-wrap`; on mobile the countdown wraps **below** the headline + CTAs. CTAs (`Shop the drop`, `Watch the film`) already wrap. Background image stays full-bleed with the bottom/left ink gradient for legibility.
- **Home product grid / Collection PLP** — desktop 3-up (4-up tweakable), tablet 2-up, phone 1-up. **Collection filter rail** (220px sidebar on desktop) stacks **above** the grid on mobile; in production convert it to a **filter button → bottom sheet / drawer**.
- **PDP** — desktop is `gallery (1.1fr) | sticky info (0.9fr)`. Mobile: gallery on top (thumbnails become a horizontal strip), info below; the sticky info column becomes static.
- **Cart / Checkout** — desktop `items (1fr) | order summary (340–360px)`. Mobile: items first, **summary stacks below**; make the summary's "Place order" CTA sticky to the bottom on phones.
- **Journal** — feature article split (`1.3fr | 1fr`) stacks; the 2-up article grid → 1-up on phone; horizontal article cards (`200px | 1fr`) stack image-over-text.
- **Account / Auth** — the split-screen auth (brand pane | form pane) stacks to form-only on mobile (hide or shrink the brand image pane). Account tabs sidebar (200px) becomes a **horizontal tab strip** on top.
- **Drops** — alternating `1fr | 1fr` chapter rows stack to image-over-copy.
- **Cookie banner** — fixed bottom, `max 560px`, centered with 16px insets. **Do not let it cover the hero's primary CTA** — on first paint either anchor it clear of the CTA zone or use a slim bar on mobile.

### Touch & accessibility

- Minimum **44×44px** hit targets on all controls (size chips, qty stepper, icon buttons).
- Honor `prefers-reduced-motion` (the kit already gates reveals/hover-swaps).
- Respect safe-area insets for the sticky header and any sticky checkout CTA.

---

## Screens / Views

> Exact colors, type and spacing live in **Design Tokens** below and in `colors_and_type.css`. Copy is verbatim from the prototype.

### 1. Home (`view: home`)

- **Purpose:** Land the current drop, drive into the collection.
- **Layout:** Sticky header → announcement bar → full-bleed **Hero** (min 600px) → **Manifesto** band (centered serif statement) → **Product grid** (index of pieces, category chips) → footer.
- **Hero copy:** eyebrow "Chapter 02 — The Shadow Cell"; headline "Precision / worn as *armour*." (the word "armour" is italic crimson); body "A limited cut of 120 pieces. Cut, dyed and finished in Johannesburg. Once it's gone, it stays gone."; CTAs "Shop the drop" (solid) + "Watch the film" (outline); a glass **DropCountdown** card (DD:HH:MM:SS, mono digits).
- **Announcement bar:** crimson, centered mono — "Drop 002 — Shadow Cell · Friday 18:00 SAST · Free shipping over R1500".

### 2. Collection / PLP (`view: collection`)

- **Purpose:** Browse + filter the full catalogue.
- **Layout:** masthead ("Shop all — N pieces" / "The Collection") → `filter rail | product grid`.
- **Filters:** category (Drop 002 / Core / Accessories) with live counts, availability (in stock), max-price slider (R0–3000), sort (Featured / Price / Newest). Filtering logic mirrors `filterProducts()` in the data layer.
- **ProductCard:** 3:4 image with **hover-swap** to a second image; status **Tag** ("New", "Sale" in crimson, "Sold out"); low-stock pill ("Only 4 left"); name + collection + `Price` (ZAR mono, strikethrough `compareAt` on sale).

### 3. Product / PDP (`view: product`)

- **Purpose:** Inspect a piece, pick a size, add to cart.
- **Layout:** back link → `ProductGallery (thumbs + main) | info column`.
- **Info column:** collection Tag → name (serif, 48px) → `Price` → `SizeSelector` (per-size stock; sold-out sizes crossed out; low-stock dot) → `QuantityStepper` → **AddToCart** (drop-aware, see business rules) → accordions (details / sizing / shipping).

### 4. Cart (`view: cart`) & Cart drawer

- **Purpose:** Review the bag.
- **Layout:** `line items | order summary`. Free-shipping **progress bar** toward R1500. Line item = thumb, name, size, `QuantityStepper`, line price, remove. Summary = subtotal, shipping, total, "Checkout". The **CartDrawer** is the same content as a right-hand slide-over (420px, `max 92vw`).

### 5. Checkout (`view: checkout`)

- **Purpose:** Convert. **Multi-step:** contact → shipping → delivery → payment.
- **Layout:** `form steps | sticky order summary`. Delivery options drive shipping cost; free standard shipping over R1500. Mock inline validation. On place → `order-confirm`.

### 6. Order confirmation (`view: order-confirm`)

- Centered success: check ring, "Order SM-XXXXX · Confirmed", "Thank you.", receipt email line, Total / Items / Delivery summary row. Clears the cart on exit.

### 7. Drops (`view: drops`)

- Release calendar. Alternating full-bleed chapter rows. Each drop shows status — **upcoming** (countdown + "Notify me"), **live** ("Live now" + shop), **soldout** ("Sold out · archived"). Numbered runs ("Numbered to 120").

### 8. Lookbook (`view: lookbook`)

- Full-bleed opener ("Shadow Cell") → editorial masonry of look tiles → "Shop this look".

### 9. Journal (`view: journal`) & Article reader

- Editorial feed: featured article split + category chips (Process / People / Culture / Drop 002) + article grid. Reader = hero, byline (author · date · read time), body, "Keep reading" (3 related).

### 10. Account / Auth (`view: account`)

- **Signed out:** split-screen auth (brand pane | login/register form). **Signed in:** tabs — Orders, Addresses, Returns, Details.

### 11. Wishlist (`view: wishlist`)

- Saved pieces grid with remove; empty state → "Shop the collection".

### 12. Search overlay

- Spotlight-style overlay; queries name + collection; suggestion chips; results list with thumb + name + price.

### 13. Utility / legal

- **PolicyPage** (Shipping, Returns, FAQ, Privacy, Terms — POPIA-aware), **CookieBanner** (POPIA opt-in with Essential/Analytics/Marketing toggles), **About** brand story, **Contact**, **Stockists**, **Size guide** (measurements table), **404**.

---

## Interactions & Behavior

- **Routing:** single `view` state object `{ name, product?, order? }`. `nav(name, extra)` swaps views and scrolls to top. Map these to real routes (see `BACKEND.md` → URL map).
- **Add to cart:** `onAdd({ ...product, size, qty })`; cart de-dupes on `id + "-" + size` (same product+size increments qty). `cartCount = Σ qty`.
- **Drop phases** drive the AddToCart button: `teaser` → "Locked — drops soon"; `notify` → "Notify me" (waitlist); `live` → "Add to bag" (disabled until a size is chosen); `soldout` → "Sold out".
- **Free-ship progress:** show remaining-to-R1500; standard shipping becomes free at/above R1500.
- **Hover-swap:** ProductCard swaps to `hoverImage` on hover (desktop). On touch, show primary image only.
- **Countdown:** ticks to a target timestamp; teaser → live transition at zero.
- **Motion:** easing `cubic-bezier(0.4,0,0.2,1)`; reveals + image hover-swap as punctuation; gate on `prefers-reduced-motion`.

## State Management

Prototype-local (lift to your store / server as noted in `BACKEND.md`):

- `view` (route), `cart[]` (line items `{...product, size, qty}`), `cartOpen`, `searchOpen`, `signedIn`, `wish[]` (product ids).
- Checkout-local: `contact`, `ship`, `delivery`, `pay`, `errors`, `placing`.
- Derived: `cartCount`, `subtotal`, `shipping`, `total`.

## Design Tokens

All defined under the `[data-theme="base"]` block of `colors_and_type.css`.

**Color (semantic):** `--bg-page` ink `#0D0D0D` · `--bg-surface` / `--bg-raised` near-black surfaces · `--primary` crimson `#B71C1C` (CTA / live / sale / hover — "voltage", used sparingly) · `--fg-heading` bone `#F5F5F5` · `--fg-body` `#b8b8b8` · `--fg-muted` grey `#6b6b6b` · `--fg-link` bone · `--fg-on-primary` bone · `--border-default` `rgba(245,245,245,0.08)` hairline · `--border-strong` stronger hairline.

**Type:** `--font-display` Instrument Serif (single 400 weight, italic for emphasis) · `--font-sans` Archivo (body + uppercase button labels) · `--font-mono` JetBrains Mono (prices, sizes, SKUs, countdown, eyebrows). Display sizes use fluid `clamp()` (e.g. hero `clamp(48px,8vw,96px)`). Eyebrows = mono, uppercase, `~0.08–0.2em` tracking.

**Spacing:** 2 / 4 / 6 / 8 / 10 / 12 / 16 / 20 / 24 / 28 / 32 / 40 / 48 / 64 / 80px. Page horizontal padding 28px (desktop) → 16px (mobile).

**Radius:** 2px almost everywhere (`--radius-sm`/`--radius-md`); round only for size chips and badges. **Shadows:** minimal — borders carry structure, not glows.

**Currency:** ZAR, symbol `R`, locale `en-ZA`, no decimals (e.g. `R1,850`). Free-ship threshold **R1500**, flat standard shipping **R95**.

## Assets

- **Photography:** placeholder **Unsplash** CDN URLs throughout (product shots, hero, lookbook, journal). **License or replace with originals** before production. Each product carries `image` + `hoverImage`.
- **Logo:** the Kgosi seal (`components/brand/KgosiSeal.tsx`) in the header; "Kgosi" set in Instrument Serif in the footer.
- **Icons:** **Material Symbols Outlined** (Google Fonts, rendered as ligatures). Common glyphs: `search`, `favorite`, `person`, `shopping_bag`, `arrow_forward`, `notifications`, `lock`, `add`, `remove`, `close`.
- **Fonts:** Instrument Serif, Archivo, JetBrains Mono, Material Symbols — all via Google Fonts CDN in the prototype. **Self-host** for production.

## Files

- `design_files/index.html` — the full, self-contained storefront prototype (now mobile-first responsive).
- `design_files/colors_and_type.css` — the token contract + `base` theme block. **Re-implement these tokens in your codebase.**
- `design_files/components/*.jsx` — readable per-surface source (commerce atoms, storefront, collection, pdp, conversion=cart/search/wishlist, checkout, drops, lookbook, journal, account, content, legal, data). **`data.jsx` is the backend seam.**
- `BACKEND.md` — **start here for backend work:** data models, REST API contract, business rules, seed data, suggested stack.
