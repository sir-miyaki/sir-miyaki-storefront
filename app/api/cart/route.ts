// Kgosi — Cart collection endpoint (spec 0007).
//   GET  /api/cart            → { lines, subtotal, shipping, total }
//   POST /api/cart  { productId, size, qty } → add/increment, returns the cart
// Maps to SM_CONFIG.api.cart. The cart is stateless: line identities live in a
// session cookie, every response recomputes prices/stock/totals from the
// catalogue (BACKEND.md §2). Rules enforced in lib/cart: de-dupe (§3.6),
// per-variant stock (§3.4), drop phase (§3.3), shipping recompute (§3.2).

import { NextRequest, NextResponse } from "next/server";
import { ok, fail, readJson, BodyTooLargeError, tooLarge } from "@/lib/http";
import { LIMITS, rateLimited } from "@/lib/rate-limit";
import { CartLineOpSchema, DeliveryIdSchema } from "@/lib/schemas";
import {
  CART_COOKIE,
  parseCart,
  serializeCart,
  buildCart,
  addLine,
  type StoredLine,
  type CartResponse,
} from "@/lib/cart";

export const dynamic = "force-dynamic";

/** Read the cart cookie off the request. */
function readCart(req: NextRequest): StoredLine[] {
  return parseCart(req.cookies.get(CART_COOKIE)?.value);
}

/** Resolve the delivery option for the shipping figure. Default = standard
 *  (the cart shows free-ship progress toward R1500). An optional ?delivery=
 *  lets the cart preview express/collect costs. */
function deliveryFrom(req: NextRequest): string {
  const raw = req.nextUrl.searchParams.get("delivery");
  if (!raw) return "standard";
  const parsed = DeliveryIdSchema.safeParse(raw);
  return parsed.success ? parsed.data : "standard";
}

/** Write the reconciled cart lines back onto a response cookie. */
function writeCart(res: NextResponse<CartResponse>, lines: StoredLine[]): NextResponse<CartResponse> {
  res.cookies.set(CART_COOKIE, serializeCart(lines), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30, // 30 days
  });
  return res;
}

export async function GET(req: NextRequest) {
  const stored = readCart(req);
  const { response, lines } = await buildCart(stored, deliveryFrom(req));
  return writeCart(ok(response), lines);
}

export async function POST(req: NextRequest) {
  const limited = rateLimited(req, "cart", LIMITS.cart);
  if (limited) return limited;

  let body: unknown;
  try {
    body = await readJson(req);
  } catch (err) {
    if (err instanceof BodyTooLargeError) return tooLarge();
    return fail("VALIDATION", "Request body must be valid JSON.", 400);
  }

  const parsed = CartLineOpSchema.safeParse(body);
  if (!parsed.success) {
    return fail("VALIDATION", "Invalid cart line.", 400, parsed.error.flatten());
  }

  const stored = readCart(req);
  const result = await addLine(stored, parsed.data);
  if (!result.ok) {
    return fail(result.code, result.message, result.status, result.details);
  }

  // Recompute + reconcile against current stock before persisting.
  const { response, lines } = await buildCart(result.lines, deliveryFrom(req));
  return writeCart(ok(response), lines);
}
