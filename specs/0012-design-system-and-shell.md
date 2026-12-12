# 0012 — Design system & app shell

- **Layer:** Frontend
- **Status:** done
- **Depends on:** 0001

## Goal
Recreate the `miyaki` token contract, fonts, icons, global layout, routing, and the reusable commerce atoms — the foundation every screen is built from. Done = the app renders a themed shell (header/footer/announcement) and exposes the atom library, mobile-first.

## Source refs

- [`../designs/colors_and_type.css`](../designs/colors_and_type.css) — the `[data-theme="miyaki"]` token block (mirror exactly).
- [`../README.md`](../README.md) — Design Tokens, Mobile-first responsive contract, Header/Footer behavior, Assets (fonts/icons).
- Atoms + chrome to port: [`../designs/components/commerce.jsx`](../designs/components/commerce.jsx) (SMIcon, Price, SMButton, Kicker, Tag, ProductCard, FilterChips, SizeSelector, QuantityStepper, AddToCart, DropCountdown) and [`../designs/components/storefront.jsx`](../designs/components/storefront.jsx) (AnnouncementBar, Header, Footer, Newsletter).
- Skill: `port-design-component`.

## Contract / data

- Global CSS (or CSS-in-JS) defining the `miyaki` semantic tokens under `data-theme="miyaki"`; components consume **only** tokens.
- Self-host Instrument Serif, Archivo, JetBrains Mono, Material Symbols Outlined (replace the prototype's Google Fonts CDN).
- `app/layout.tsx`: themed `<html data-theme="miyaki">`, Header + AnnouncementBar + Footer wrapping page content; app routing for the BACKEND.md §2 route map.
- A typed atom library (e.g. `components/ui/*`) for the commerce atoms above, with the same props/behavior as the prototype (hover-swap, drop-aware AddToCart phases, mono Price with strikethrough `compareAt`, per-size SizeSelector states).
- Mobile-first: base ~360px; breakpoints at 460 / 720px. Header collapses per README (icon cluster + scrollable nav strip / drawer); 44×44px hit targets; honor `prefers-reduced-motion`.

## Acceptance criteria

- [x] Tokens match `colors_and_type.css` values; no hard-coded hex in components.
- [x] Fonts + Material Symbols self-hosted and rendering.
- [x] Header/Footer/AnnouncementBar render and are responsive (≤720px collapse behavior).
- [x] Atom library exports working Price, SMButton, Tag, ProductCard, SizeSelector, QuantityStepper, AddToCart (4 phases), DropCountdown.
- [x] App root carries `data-theme="miyaki"`; layout wraps all routes.

## Test / verify plan

- Component tests (Vitest + jsdom) for atoms: Price formats ZAR + strikethrough, AddToCart renders the correct label per phase, SizeSelector disables sold-out sizes.
- Manual: load `/` at 360 / 460 / 720 / 1200px and confirm responsive header + theme.

## Out of scope

- Page content (each screen spec). Wiring to real API (still uses `SM_API` mock until 0023).
