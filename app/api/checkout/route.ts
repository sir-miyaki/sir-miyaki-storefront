// Sir Miyaki — Checkout endpoint (spec 0008).
//   POST /api/checkout  { contact, ship, delivery, items } → Order
// Maps to SM_CONFIG.api.checkout / SM_API.createCheckout. The server validates
// the payload (Zod), recomputes subtotal/shipping/total from catalogue prices +
// the chosen delivery option, re-validates each line's per-variant stock and the
// drop phase, then creates the Order (+ OrderLine snapshots) and decrements stock
// in ONE transaction (BACKEND.md §2, §3.2/3.3/3.4). Client prices/totals are
// never trusted. No card data is accepted or stored — PayFast is the gateway
// boundary (stubbed); we persist only fulfilment data (POPIA §3.7).

import type { NextRequest } from "next/server";
import { ok, fail } from "@/lib/http";
import { CheckoutSchema } from "@/lib/schemas";
import { createCheckout } from "@/lib/order";
import { getSessionCustomerId } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("VALIDATION", "Request body must be valid JSON.", 400);
  }

  const parsed = CheckoutSchema.safeParse(body);
  if (!parsed.success) {
    return fail("VALIDATION", "Invalid checkout payload.", 400, parsed.error.flatten());
  }

  // Guest checkout is allowed; associate the order with a customer if signed in.
  const customerId = await getSessionCustomerId();

  const result = await createCheckout(parsed.data, customerId);
  if (!result.ok) {
    return fail(result.code, result.message, result.status, result.details);
  }

  return ok(result.order, 201);
}
