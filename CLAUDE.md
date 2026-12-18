# CLAUDE.md — Kgosi

Operating manual for building the Kgosi storefront.

> **Read [`STYLE_RULES.md`](STYLE_RULES.md) first, every session.** It holds
> Tshepo's rules and wins over everything below: the original storefront is the
> only design ("No look should change"), only the original fonts, the seal with no
> "KGOSI" word beside it, "Do not ever take a shortcut to build something",
> independent reviewers and all tests before any merge, never merge into main
> without Tshepo's yes. `npm run style:check` enforces part of it in CI.
>
> Then read the development playbook in [`docs/playbook/`](docs/playbook/README.md)
> and add a lesson there whenever a miss is caught.

## What this project is

Kgosi is a dark, cinematic-editorial **e-commerce storefront** for a Johannesburg streetwear label that sells **numbered, limited "drops"** (cut once, numbered, sold through, then archived — never restocked). That one rule drives most of the UI: countdowns, "notify me", "sold out", low-stock indicators. Sales are in **South African Rand (ZAR)**, shipping within South Africa.

This repo is a **spec-driven handoff**. The work is to recreate the finished prototype as a real, full-stack app, driven by the specs in [`/specs`](specs/README.md).

### Source-of-truth documents (do not duplicate, link to them)

- [`designs/`](designs/) — the **frozen, high-fidelity prototype** (14 `.jsx` components + `index.html` + `colors_and_type.css`). **Read-only. Port from it; never edit it.** It defines exact look, copy, motion, and behavior.
- [`BACKEND.md`](BACKEND.md) — domain model (§1), REST contract (§2), server-side business rules (§3), seed data (§4). **Authoritative for backend.**
- [`README.md`](README.md) — the 13 screens, the **mobile-first responsive contract**, interactions, design tokens, assets. **Authoritative for frontend.**
- [`designs/components/data.jsx`](designs/components/data.jsx) — the **backend seam**: `SM_CONFIG` (config + endpoint paths) and `SM_API` (async methods whose signatures already match the REST API). This is the integration contract.

## Stack (decided)

- **Next.js (App Router) + TypeScript** — UI in `app/**`, API route handlers in `app/api/**`. Backend and frontend co-located.
- **Prisma + Postgres** — schema in `prisma/schema.prisma`, seed in `prisma/seed.ts`.
- **Zod** — all request validation.
- **Vitest** — tests, co-located as `*.test.ts(x)` or under `__tests__/`.

> This `app/` + `prisma/` layout **supersedes** the bare `src/backend|frontend|database` directories that shipped with the handoff. Those were placeholder scaffolding; we co-locate in Next.js instead. The empty `src/.claude/` is ignored — the authoritative Claude config is the root [`.claude/`](.claude/).

## The integration contract (the seam)

The prototype reads all data through `SM_API.*` in [`data.jsx`](designs/components/data.jsx), and endpoint paths live in `SM_CONFIG.api`. When building:

- **Backend** route handlers MUST live at the exact `SM_CONFIG.api` paths and return the shapes in [BACKEND.md](BACKEND.md) §2.
- **Frontend** keeps the `SM_API` shape stable; the final integration step (spec `0023`) replaces each `SM_API` body's mock with a real `fetch()` to its endpoint. Keep signatures identical so screens bind with no change.

## Backend rules (enforce server-side — never trust the client)

From [BACKEND.md](BACKEND.md) §3:

1. **Money is integer ZAR**, no decimals. Format `R{n.toLocaleString("en-ZA")}` → `R1,850`.
2. **Shipping**: free standard at/above **R1500** subtotal, else **R95**; express **R180**; collect **R0**. Recompute server-side from the catalogue + delivery option on every cart/checkout call.
3. **Stock** is per **Variant** (size). Re-validate before confirming an order; reject/adjust if a size sold out mid-session. All sizes at 0 → product `soldOut`.
4. **Drop phase** is enforced: a `soldout` or `upcoming` product cannot be purchased.
5. **Cart de-dupe**: lines keyed by `productId + "-" + size`; same product+size increments qty.
6. **Sale**: when `compareAt > price`, expose both so the UI can strike through and tag "Sale".
7. **POPIA**: cookie consent is opt-in (Essential on; Analytics/Marketing default off). Collect only fulfilment data; **never store card data** (gateway = PayFast). Support access/correction/deletion.

## Frontend rules

From [README.md](README.md):

- **Mobile-first.** Author base styles for ~360px, layer breakpoints upward at **460px** and **720px**. (Phone <460 = 1-col; tablet 460–720 = 2-up; desktop >720 = full multi-column.)
- **Mirror the `base` token contract** from [`colors_and_type.css`](designs/colors_and_type.css). Apply via `data-theme="base"` on the app root. Components read **only semantic tokens** (`--primary`, `--bg-page`, `--fg-heading`, `--font-display`, `--radius-md`, …) — never hard-coded hex.
- **Type**: Instrument Serif (display), Archivo (body/buttons), JetBrains Mono (prices/sizes/eyebrows/countdown). Fluid `clamp()` sizes.
- **Icons**: Material Symbols Outlined. **Self-host** all fonts for production (prototype uses Google Fonts CDN).
- **Copy is verbatim** from the prototype. **44×44px** min hit targets. Honor `prefers-reduced-motion`. Easing `cubic-bezier(0.4,0,0.2,1)`.
- **Routes** (from BACKEND.md §2): `/` · `/shop` · `/product/:id` · `/cart` · `/checkout` · `/order/:id` · `/drops` · `/lookbook` · `/journal` + `/journal/:id` · `/account` · `/wishlist` · `/about` · `/contact` · `/stockists` · `/size-guide` · `/policy/:slug`.

## Conventions

- **API responses**: success returns the contract shape directly; errors return `{ error: { code, message, details? } }` with the right HTTP status. Validate every input with Zod.
- **Money helper + shipping calc + drop-phase + stock helpers** live in one shared module (`lib/`) and are reused everywhere (see spec `0011`). Do not re-implement inline.
- **Tests** assert status + body shape + the business-rule edge cases (sold-out size, sub-R1500 shipping, drop-phase rejection).
- **Commands** (after scaffold): `npm run dev`, `npm test`, `npm run db:migrate`, `npm run db:seed`.
- **Copy**: before any marketing or product copy ships, check it against the humanizer guide and rewrite what it flags. See [`docs/writing/README.md`](docs/writing/README.md).

## Spec-driven workflow

All work is described in [`/specs`](specs/README.md). Each spec is atomic, has a status (`todo|in-progress|done`) and `depends-on`, and ends with an acceptance checklist + verify plan.

Every spec is built by a **dev + test agent pair**, so implementation and verification happen together per feature:

- **`spec-builder`** (DEV) — writes the production code for a spec. Edits implementation only.
- **`spec-tester`** (TEST/QA) — independently authors one or more unit/integration tests for **every acceptance criterion** + the spec's verify plan, runs them, and **gates `done`**. Edits test files only.

They run in a **red-green loop**: dev implements → tester runs the acceptance suite → failing criteria go back to dev → repeat until all criteria are green. The tester (not the dev) flips the spec to `done`. Neither edits the other's domain, and neither edits `designs/`.

Commands:

- Build everything end-to-end: **`/build-app`** (orchestrator — runs each spec through the dev+test pair, in dependency order).
- Build one spec: **`/spec <id>`** (deploys the dev+test pair for that spec).
- See progress + next recommended spec: **`/spec-status`**.
- Author a new spec: **`/spec-new <title>`**.

**Definition of done for a spec**: every acceptance criterion has at least one passing test, the full suite is green, the spec file + the status table in [`specs/README.md`](specs/README.md) are updated to `done` (by the tester), and nothing in `designs/` was modified.
