---
name: implement-endpoint
description: >-
  Canonical recipe for a Sir Miyaki API route handler: Zod-validate input,
  recompute prices/totals from the DB, enforce stock + drop-phase server-side,
  return the BACKEND.md §2 shape and the standard error shape, at the exact
  SM_CONFIG.api path. Use for specs 0004–0010 or any new backend endpoint.
---

# Implement an API endpoint

Drives the Backend specs ([`0004`](../../../specs/0004-products-api.md)–[`0010`](../../../specs/0010-waitlist-newsletter-api.md)). Read the target spec + [`BACKEND.md §2/§3`](../../../BACKEND.md) + the seam [`data.jsx`](../../../designs/components/data.jsx).

## The recipe (every handler)
1. **Path**: place the route handler at the exact `SM_CONFIG.api` path (`app/api/products/route.ts`, `app/api/cart/[lineId]/route.ts`, …). The frontend binds to these paths.
2. **Validate** the request (query/body) with the Zod schema from [`lib/schemas.ts`](../../../specs/0011-business-rules-and-validation.md) (spec 0011). On failure → standard error response.
3. **Load from DB** via the `lib/db.ts` Prisma client. **Never trust client-sent prices, totals, or stock.**
4. **Apply business rules** using the shared helpers (spec 0011): `cartTotals`/`shippingFor` (recompute money), `validateStock`, `phaseFor`/`isPurchasable`. Free standard shipping ≥ R1500 else R95; reject sold-out/non-live purchases; de-dupe cart lines on `productId-size`.
5. **Mutations are transactional** (e.g. checkout: create order + decrement stock atomically; roll back on any stale-stock line).
6. **Respond**: success returns the BACKEND.md §2 shape directly via `ok(...)`; errors via `fail(code, message, status, details?)` → `{ error: { code, message, details? } }`.

## Verify
- Use the `api-test` skill: assert status + body shape + the edge cases (over-stock, sold-out/non-live rejection, shipping at 1499/1500, de-dupe, total recompute ignoring client values, 404s, 401s for auth).

## Do not
- Re-implement money/shipping/stock/phase logic inline — import from `lib/`. Don't change `SM_API` signatures. Don't return raw DB errors or password hashes.
