// Kgosi — Cart line endpoint (spec 0007).
//   PATCH  /api/cart/:lineId  { qty } → set qty (0 removes); re-checks stock
//   DELETE /api/cart/:lineId          → remove the line
// :lineId is the de-dupe key `productId-size`. Every response recomputes the
// cart from the catalogue (BACKEND.md §2) and persists the reconciled lines.

import { NextRequest, NextResponse } from "next/server";
import { ok, fail, readJson, BodyTooLargeError, tooLarge } from "@/lib/http";
import { LIMITS, rateLimited } from "@/lib/rate-limit";
import { CartQtyPatchSchema, DeliveryIdSchema } from "@/lib/schemas";
import {
  CART_COOKIE,
  parseCart,
  serializeCart,
  buildCart,
  setLineQty,
  removeLine,
  type StoredLine,
  type CartResponse,
} from "@/lib/cart";

export const dynamic = "force-dynamic";

function readCart(req: NextRequest): StoredLine[] {
  return parseCart(req.cookies.get(CART_COOKIE)?.value);
}

function deliveryFrom(req: NextRequest): string {
  const raw = req.nextUrl.searchParams.get("delivery");
  if (!raw) return "standard";
  const parsed = DeliveryIdSchema.safeParse(raw);
  return parsed.success ? parsed.data : "standard";
}

function writeCart(res: NextResponse<CartResponse>, lines: StoredLine[]): NextResponse<CartResponse> {
  res.cookies.set(CART_COOKIE, serializeCart(lines), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ lineId: string }> }
) {
  const limited = rateLimited(req, "cart", LIMITS.cart);
  if (limited) return limited;
  const { lineId } = await params;

  let body: unknown;
  try {
    body = await readJson(req);
  } catch (err) {
    if (err instanceof BodyTooLargeError) return tooLarge();
    return fail("VALIDATION", "Request body must be valid JSON.", 400);
  }

  const parsed = CartQtyPatchSchema.safeParse(body);
  if (!parsed.success) {
    return fail("VALIDATION", "Invalid quantity.", 400, parsed.error.flatten());
  }

  const stored = readCart(req);
  const result = await setLineQty(stored, lineId, parsed.data.qty);
  if (!result.ok) {
    return fail(result.code, result.message, result.status, result.details);
  }

  const { response, lines } = await buildCart(result.lines, deliveryFrom(req));
  return writeCart(ok(response), lines);
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ lineId: string }> }
) {
  const limited = rateLimited(req, "cart", LIMITS.cart);
  if (limited) return limited;
  const { lineId } = await params;
  const stored = readCart(req);
  const next = removeLine(stored, lineId);
  const { response, lines } = await buildCart(next, deliveryFrom(req));
  return writeCart(ok(response), lines);
}
