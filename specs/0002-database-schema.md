# 0002 — Database schema

- **Layer:** Foundation
- **Status:** done
- **Depends on:** 0001

## Goal

Model the full domain as Prisma schema + a first migration, so the catalogue, drops, journal, cart/orders, customers, and capture lists all have typed, related tables. Done = migration applies cleanly to Postgres and `prisma generate` produces a usable client.

## Source refs

- [`../BACKEND.md`](../BACKEND.md) §1 (domain model — the TypeScript interfaces) and "Relationships".
- Skill: `model-prisma-schema`.

## Contract / data

Translate each [BACKEND.md](../BACKEND.md) §1 interface into a Prisma model in `prisma/schema.prisma`:

- **Product** (`id`, `name`, `collection`, `cat` enum `drop002|core|access`, `price` Int, `compareAt` Int?, `image`, `hoverImage?`, `tag?`, `tagTone?`, `lowStock?` Int, `soldOut` Boolean, `dropId?` FK) **1—N** **Variant** (`id`, `size`, `stock` Int, `sku?`, `productId` FK).
- **Drop** (`id`, `n`, `title`, `status` enum `upcoming|live|soldout`, `target?` BigInt/DateTime, `window`, `pieces`, `blurb`, `image`, optional `totalPieces` Int) **1—N** Product.
- **Article** (`id`, `kicker`, `category`, `title`, `excerpt`, `body?`, `date` DateTime, `read`, `author`, `image`, `feature` Boolean).
- **Order** (`id`, contact fields, ship fields, `delivery` Json or relation, `subtotal`, `shipping`, `total` Int, `status` enum `confirmed|processing|shipped|delivered|cancelled`, `createdAt`, optional `customerId` FK) **1—N** **OrderLine** (snapshot of `CartLine`: `name`, `size`, `qty`, `price`, `image`, `productId`).
- **Customer** (`id`, `name`, `email` unique, `passwordHash`, `memberSince`) **1—N** Order, **1—N** **Address** (`id`, `label`, `line1`, `cityLine`, `isDefault`).
- **WaitlistEntry** (`email`, `dropId?`, `productId?`, `createdAt`).
- **Newsletter** (`email` unique, `createdAt`).

Money fields are `Int` (ZAR, no decimals). Enums mirror the union types in §1. Add indexes on FKs and `Customer.email`.

## Acceptance criteria

- [x] Every §1 interface has a corresponding model; field types match (money = Int).
- [x] Relations + FKs match BACKEND.md "Relationships" (Product→Drop, Product→Variant, Order→OrderLine, Customer→Order/Address, Waitlist→Drop/Product).
- [x] Enums for `Category`, `DropStatus`, `ArticleCategory`, order status.
- [x] `prisma migrate dev` creates the initial migration and applies it.
- [x] `prisma generate` succeeds; `lib/db.ts` client imports the new models.

## Test / verify plan

- `npx prisma migrate dev --name init` then `npx prisma validate`.
- Open `npx prisma studio` and confirm all tables exist with expected columns.

## Out of scope

- Seeding rows (0003). Any API or business logic.
