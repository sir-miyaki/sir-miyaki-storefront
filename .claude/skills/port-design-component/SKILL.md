---
name: port-design-component
description: >-
  Translate a designs/*.jsx prototype component into a real Next.js + TypeScript
  component: semantic tokens only, mobile-first (460/720 breakpoints), verbatim
  copy, Material Symbols icons, bound to SM_API. The core frontend skill — use
  for spec 0012 (design system/atoms) and every screen spec 0013–0022.
---

# Port a design component

Drives the Frontend specs ([`0012`](../../../specs/0012-design-system-and-shell.md)–[`0022`](../../../specs/0022-utility-legal.md)). The `designs/` prototype is the **single source of truth — read it, never edit it.**

## Before porting
- Read the spec's named `designs/components/*.jsx` source, the matching [`README.md`](../../../README.md) §Screen, and the token contract [`colors_and_type.css`](../../../designs/colors_and_type.css).
- Confirm the atom library (spec 0012) exists; reuse Price, SMButton, SMIcon, Tag, ProductCard, SizeSelector, QuantityStepper, AddToCart, DropCountdown rather than rebuilding.

## Porting rules
1. **Fidelity**: layout, structure, and **copy are verbatim** from the prototype (e.g. the home headline's italic-crimson "armour"). No paraphrasing.
2. **Tokens only**: style via the `miyaki` semantic tokens (`--primary`, `--bg-page`, `--fg-heading`, `--font-display`, `--radius-md`, …). **No hard-coded hex.** App root carries `data-theme="miyaki"`.
3. **Mobile-first**: author base styles for ~360px, then layer breakpoints at **460px** and **720px** per the README per-surface behavior (e.g. grids 1→2→3-up; filter rail → bottom sheet; sticky checkout CTA on phones). **44×44px** min hit targets.
4. **Type/icons**: Instrument Serif / Archivo / JetBrains Mono; Material Symbols Outlined. Fluid `clamp()` sizes.
5. **Motion**: easing `cubic-bezier(0.4,0,0.2,1)`; gate reveals/hover-swaps on `prefers-reduced-motion`.
6. **Data**: bind to `SM_API.*` (mock until spec 0023) — keep its signatures stable; add loading/error states where data is fetched.
7. **TypeScript**: type props; prefer Server Components, mark interactive parts `"use client"`.

## Verify
- Component tests (Vitest + jsdom) for behavior the spec lists (e.g. AddToCart phase→label, SizeSelector disables sold-out sizes, filters narrow the grid).
- Manual: load the route at 360 / 460 / 720 / 1200px; confirm the responsive transitions match the README.

## Do not
- Edit anything under `designs/`. Don't hard-code colors. Don't drop or reword prototype copy. Don't change `SM_API` shapes.
