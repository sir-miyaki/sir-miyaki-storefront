// Sir Miyaki — checkout client seam (spec 0017).
//
// The checkout submit + the confirmation read both route through this one small,
// swappable module so the route components never touch `fetch`/SM_API directly.
//
// SUBMIT goes through SM_API.createCheckout (lib/sm-api.ts) — the integration
// contract whose signature already matches POST /api/checkout. Today its body is
// the prototype mock; spec 0023 swaps ONLY that body to a real fetch(), and this
// module then carries a confirmed Order straight through with no change here.
//
// READ (the /order/:id confirmation) hits GET /api/order/:id directly for now;
// SM_API has no order-read method yet, so we keep it isolated behind this helper
// (mirroring lib/cart-client.ts) so the 0023 swap is mechanical.
//
// The server is authoritative for ALL money/stock/drop-phase: we send identity +
// qty only and render whatever the server returns. No card data is ever sent.

import { SM_API, SM_CONFIG, type SMCheckoutResult } from "@/lib/sm-api";
import type { OrderResponse } from "@/lib/order";

// GET /api/order/:id — the confirmation read, now via the canonical SM_CONFIG.api
// .order entry added in spec 0023. SM_API has no order-read method, so it stays
// behind this helper (mirroring lib/cart-client).
const ORDER_PATH = SM_CONFIG.api.order;

/** What the route collects across the steps (card fields are NEVER included). */
export interface CheckoutInput {
  contact: { email: string; phone: string };
  ship: {
    first: string;
    last: string;
    addr: string;
    city: string;
    code: string;
    province: string;
  };
  /** A DELIVERY_OPTS id ("standard" | "express" | "collect"). */
  delivery: string;
  /** Line identity + qty only — the server recomputes price/totals. */
  items: { id: string; size: string; qty: number }[];
}

/** Raised on a non-OK checkout/order request so callers can surface the message. */
export class CheckoutError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "CheckoutError";
    this.status = status;
    this.code = code;
  }
}

/**
 * Place an order. Submits through SM_API.createCheckout (the integration seam).
 * Returns the confirmed result (at minimum `{ id, status }`); the confirmation
 * page then reads the full Order from GET /api/order/:id.
 */
export async function placeOrder(input: CheckoutInput): Promise<SMCheckoutResult> {
  try {
    // SM_API.createCheckout takes the loose seam shape (Record<string, unknown>);
    // our CheckoutInput satisfies POST /api/checkout's CheckoutSchema at runtime.
    const result = await SM_API.createCheckout(input as unknown as Record<string, unknown>);
    if (!result || typeof result.id !== "string") {
      throw new CheckoutError("Checkout did not return an order.", 500);
    }
    return result;
  } catch (err) {
    if (err instanceof CheckoutError) throw err;
    // A real fetch() (post-0023) may reject with the standard error body; surface
    // its message/code/status when present, else a generic fallback.
    const e = err as { message?: string; status?: number; code?: string };
    throw new CheckoutError(
      e?.message || "We couldn't place your order. Please try again.",
      typeof e?.status === "number" ? e.status : 500,
      e?.code
    );
  }
}

/** Read a confirmed order for the /order/:id confirmation screen. */
export async function getOrder(id: string): Promise<OrderResponse> {
  const path = ORDER_PATH.replace(":id", encodeURIComponent(id));
  const res = await fetch(path, { method: "GET", cache: "no-store" });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      body && typeof body === "object" && body.error?.message
        ? (body.error.message as string)
        : `Order request failed (${res.status}).`;
    throw new CheckoutError(message, res.status, body?.error?.code);
  }
  return body as OrderResponse;
}
