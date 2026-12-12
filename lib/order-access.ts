// Kgosi — who may read an order.
// An order holds a shopper's name, email, phone and address, so GET
// /api/order/:id must not hand it to anyone who guesses an id. Two people may
// read an order: the signed-in customer who owns it, and the browser that
// placed it (checkout sets a signed, httpOnly cookie listing the order ids it
// created, scoped to /api/order). Everyone else gets a plain 404, so the
// endpoint never confirms whether an id exists.

import { SignJWT, jwtVerify } from "jose";
import type { NextResponse } from "next/server";
import { sessionSecret } from "./auth";

export const ORDER_ACCESS_COOKIE = "kg_order_access";
const MAX_AGE = 60 * 60 * 24 * 7; // a week: long enough to reopen the confirmation
export const MAX_ORDERS = 10;
const AUDIENCE = "kgosi:order-access";

// A key of its own (derived from the session secret), so an order-access
// token can never be read as a session token or the other way round.
function orderAccessKey(): Uint8Array {
  const base = sessionSecret();
  const prefix = new TextEncoder().encode("kgosi-order-access:");
  const key = new Uint8Array(prefix.length + base.length);
  key.set(prefix);
  key.set(base, prefix.length);
  return key;
}

/** The order ids this browser may see. Invalid or expired token → []. */
export async function readOrderAccess(token: string | undefined): Promise<string[]> {
  if (!token) return [];
  try {
    const { payload } = await jwtVerify(token, orderAccessKey(), {
      algorithms: ["HS256"],
      audience: AUDIENCE,
    });
    const orders = (payload as { orders?: unknown }).orders;
    return Array.isArray(orders) ? orders.filter((o): o is string => typeof o === "string") : [];
  } catch {
    return [];
  }
}

/** Mint a token for `ids` (newest last, capped at MAX_ORDERS). */
export async function createOrderAccessToken(ids: string[]): Promise<string> {
  const unique = Array.from(new Set(ids)).slice(-MAX_ORDERS);
  return new SignJWT({ orders: unique })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(orderAccessKey());
}

/** Add `orderId` to the browser's access cookie on `res`. */
export async function grantOrderAccess(
  res: NextResponse,
  existingToken: string | undefined,
  orderId: string,
): Promise<void> {
  const ids = await readOrderAccess(existingToken);
  const token = await createOrderAccessToken([...ids, orderId]);
  res.cookies.set({
    name: ORDER_ACCESS_COOKIE,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/order",
    maxAge: MAX_AGE,
  });
}

/** True when this browser placed the order, or its signed-in owner asks. */
export async function canReadOrder(
  order: { id: string; customerId: string | null },
  accessToken: string | undefined,
  sessionCustomerId: string | null,
): Promise<boolean> {
  if (sessionCustomerId && order.customerId === sessionCustomerId) return true;
  const ids = await readOrderAccess(accessToken);
  return ids.includes(order.id);
}
