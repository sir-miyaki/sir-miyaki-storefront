// Kgosi — Checkout endpoint (spec 0008).
//   POST /api/checkout  { contact, ship, delivery, items } → Order
// Maps to SM_CONFIG.api.checkout / SM_API.createCheckout. The server validates
// the payload (Zod), recomputes subtotal/shipping/total from catalogue prices +
// the chosen delivery option, re-validates each line's per-variant stock and the
// drop phase, then creates the Order (+ OrderLine snapshots) and decrements stock
// in ONE transaction (BACKEND.md §2, §3.2/3.3/3.4). Client prices/totals are
// never trusted. No card data is accepted or stored — PayFast is the gateway
// boundary (stubbed); we persist only fulfilment data (POPIA §3.7).

import type { NextRequest } from "next/server";
import { ok, fail, readJson, BodyTooLargeError, tooLarge } from "@/lib/http";
import { CheckoutSchema } from "@/lib/schemas";
import { createCheckout } from "@/lib/order";
import { getSessionCustomerId } from "@/lib/auth";
import { ORDER_ACCESS_COOKIE, grantOrderAccess } from "@/lib/order-access";
import { LIMITS, rateLimited } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const limited = rateLimited(req, "checkout", LIMITS.checkout);
  if (limited) return limited;

  let body: unknown;
  try {
    body = await readJson(req);
  } catch (err) {
    if (err instanceof BodyTooLargeError) return tooLarge();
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

  // Let this browser (and otherwise only the signed-in owner) reopen the order.
  // The order is already saved and stock taken, so a cookie problem must not
  // turn into an error that makes the shopper pay twice.
  const res = ok(result.order, 201);
  try {
    await grantOrderAccess(res, req.cookies.get(ORDER_ACCESS_COOKIE)?.value, result.order.id);
  } catch (err) {
    console.error("[checkout] could not set order access cookie", err);
  }
  return res;
}
