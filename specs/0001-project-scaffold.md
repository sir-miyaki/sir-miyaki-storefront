# 0001 — Project scaffold

- **Layer:** Foundation
- **Status:** done
- **Depends on:** —

## Goal
Stand up the Next.js + TypeScript + Prisma + Zod + Vitest project so every later spec has a place to put code and a way to run it. Done = `npm run dev` boots, `npm test` runs (even with zero tests), and Prisma can talk to a Postgres database.

## Source refs
- [`../CLAUDE.md`](../CLAUDE.md) — stack decision, conventions, run commands.
- [`../BACKEND.md`](../BACKEND.md) §5 (suggested approach), §2 (route map → informs `app/` routing).
- Skill: `scaffold-backend`.

## Contract / data
Produce at the repo root:
- `package.json` with scripts: `dev`, `build`, `start`, `test`, `lint`, `db:migrate` (`prisma migrate dev`), `db:seed` (`prisma db seed`), `db:studio`.
- `next.config.*`, `tsconfig.json`, `app/` (App Router) with a root `layout.tsx` (sets `<html data-theme="miyaki">`) and a placeholder `page.tsx`.
- `prisma/schema.prisma` with the Postgres datasource + generator only (models come in 0002). `prisma.config` / seed hook pointing at `prisma/seed.ts`.
- A shared Prisma client singleton at `lib/db.ts`.
- `lib/` directory for shared helpers (filled by 0011).
- `.env.example` with `DATABASE_URL` (and a comment for the PayFast / email keys used later).
- `.gitignore` (node_modules, `.next`, `.env`, etc.).
- Vitest config wired for both node (API) and jsdom (component) tests.

## Acceptance criteria
- [x] `npm install` succeeds; `package.json` has all scripts above.
- [x] `npm run dev` serves the placeholder page at `/`.
- [x] Root layout applies `data-theme="miyaki"` on `<html>`.
- [x] `npx prisma validate` passes against the datasource.
- [x] `npm test` runs the (empty) Vitest suite without error.
- [x] `.env.example` and `.gitignore` present; no real secrets committed.

## Test / verify plan
- Run `npm run dev` and load `/`.
- Run `npx prisma validate`.
- Run `npm test`.

## Out of scope
- Any Prisma models (0002), seed data (0003), endpoints, or screens. No real `.env` secrets.
