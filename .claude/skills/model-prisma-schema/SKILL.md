---
name: model-prisma-schema
description: >-
  Translate the Sir Miyaki domain model (BACKEND.md §1 interfaces) into Prisma
  models, relations, enums, and a migration. Use for spec 0002 (database schema)
  or whenever a new entity/field from the domain model needs to be added to
  prisma/schema.prisma.
---

# Model the Prisma schema

Drives spec [`0002`](../../../specs/0002-database-schema.md). Source of truth: [`BACKEND.md §1`](../../../BACKEND.md) (the TypeScript interfaces + "Relationships").

## Rules
- **One Prisma model per §1 interface**: Product, Variant, Drop, Article, Order (+ OrderLine for the `CartLine` snapshot), Customer, Address, WaitlistEntry, Newsletter.
- **Money is `Int`** (ZAR, no decimals) — `price`, `compareAt`, `subtotal`, `shipping`, `total`, etc.
- **Enums** for the union types: `Category` (`drop002|core|access`), `DropStatus` (`upcoming|live|soldout`), `ArticleCategory`, order `status`.
- **Relations** mirror BACKEND.md "Relationships":
  - `Product.dropId → Drop.id` (optional; Core pieces have none).
  - `Product 1—N Variant` (size-level stock — the unit you decrement).
  - `Order 1—N OrderLine`; `OrderLine` snapshots name/price/size/image at purchase.
  - `Customer 1—N Order`, `Customer 1—N Address`.
  - `WaitlistEntry → Drop? / Product?`.
- Add `@unique` on `Customer.email` + `Newsletter.email`; index FKs. Add `Drop.totalPieces` (Int?) for the numbered-run cap.
- Store dates as `DateTime`; `Drop.target` as the countdown instant.

## Verify
- `npx prisma migrate dev --name <change>` applies cleanly; `npx prisma validate` passes; `npx prisma generate` succeeds and `lib/db.ts` sees the models. Spot-check tables in `prisma studio`.

## Do not
- Seed data here (that's 0003). Don't store money as Float/Decimal. Don't diverge field names from §1 without noting why.
