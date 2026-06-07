---
name: scaffold-backend
description: >-
  Bootstrap the Sir Miyaki app: Next.js (App Router) + TypeScript + Prisma +
  Postgres + Zod + Vitest, with scripts, env, gitignore, and a themed shell.
  Use for spec 0001 (project scaffold) or whenever the project needs its initial
  toolchain set up before any models/endpoints/screens exist.
---

# Scaffold the backend (and app foundation)

Drives spec [`0001`](../../../specs/0001-project-scaffold.md). Read [`/CLAUDE.md`](../../../CLAUDE.md) for the locked stack first.

## Steps
1. **Init Next.js + TS** at the repo root (App Router). Confirm the chosen versions before installing (do not assume — check the latest stable).
2. **Add dependencies**: `prisma`, `@prisma/client`, `zod`, `vitest`, jsdom + testing-library for component tests, a password hasher (for later auth).
3. **package.json scripts**: `dev`, `build`, `start`, `test`, `lint`, `db:migrate` (`prisma migrate dev`), `db:seed` (`prisma db seed`), `db:studio` (`prisma studio`).
4. **Prisma**: `prisma/schema.prisma` with the Postgres datasource + client generator only (no models yet). Configure the seed hook to run `prisma/seed.ts` (via `tsx`/`ts-node`).
5. **Prisma client singleton** at `lib/db.ts` (guard against hot-reload duplication in dev).
6. **App shell**: `app/layout.tsx` sets `<html data-theme="miyaki">`; a placeholder `app/page.tsx`. Create the empty `lib/` for shared helpers.
7. **Env + ignore**: `.env.example` with `DATABASE_URL` (+ commented PayFast/email keys); `.gitignore` (`node_modules`, `.next`, `.env`, build output). Never commit real secrets.
8. **Vitest config** for both `node` (API/lib) and `jsdom` (components).

## Verify
- `npm install` clean → `npm run dev` serves `/` → `npx prisma validate` passes → `npm test` runs the empty suite.

## Do not
- Add models, seed rows, endpoints, or screens here — those are later specs. Don't invent secret values.
