// Sir Miyaki — shipping & totals (spec 0011).
// Single source for the money math (BACKEND.md §3.2):
//   freeShipThreshold = 1500, flatShipping = 95.
//   standard: free at/above R1500 subtotal, else R95.
//   express:  R180.  collect: R0.
// Delivery constants are reused from lib/delivery.ts (DELIVERY_OPTS, spec 0003)
// rather than duplicated here. All amounts are integer ZAR.
// Totals are ALWAYS recomputed server-side from catalogue prices — the client's
// price/subtotal/total are never trusted (BACKEND.md §2).

import { DELIVERY_OPTS, type DeliveryOption } from "./delivery";

export const FREE_SHIP_THRESHOLD = 1500; // SM_CONFIG.freeShipThreshold
export const FLAT_SHIPPING = 95; // SM_CONFIG.flatShipping

/** Look up a delivery option by id (from the shared DELIVERY_OPTS). */
export function deliveryOptionFor(deliveryId: string): DeliveryOption | undefined {
  return DELIVERY_OPTS.find((o) => o.id === deliveryId);
}

/**
 * Shipping cost (integer ZAR) for a given subtotal + delivery option.
 * - "standard" → free (0) when subtotal >= R1500, else R95 (flat).
 * - "express"  → R180.
 * - "collect"  → R0.
 * Throws on an unknown deliveryId so callers surface a validation error.
 */
export function shippingFor(subtotal: number, deliveryId: string): number {
  const opt = deliveryOptionFor(deliveryId);
  if (!opt) {
    throw new RangeError(`shippingFor: unknown delivery option "${deliveryId}"`);
  }
  if (opt.id === "standard") {
    return subtotal >= FREE_SHIP_THRESHOLD ? 0 : FLAT_SHIPPING;
  }
  // express / collect (and any future flat-priced option) use their listed price.
  return opt.price;
}

/** A line whose price has been resolved from the catalogue (DB), not the client. */
export interface PricedLine {
  /** Unit price in integer ZAR, sourced from the catalogue. */
  price: number;
  /** Quantity (>= 1). */
  qty: number;
}

export interface CartTotals {
  subtotal: number;
  shipping: number;
  total: number;
}

/**
 * Recompute cart totals from authoritative (catalogue) line prices + the chosen
 * delivery option. Callers must pass lines whose `price` was resolved from the
 * DB — any client-sent subtotal/total is ignored by design.
 */
export function cartTotals(
  lines: ReadonlyArray<PricedLine>,
  deliveryId: string
): CartTotals {
  const subtotal = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
  const shipping = shippingFor(subtotal, deliveryId);
  return { subtotal, shipping, total: subtotal + shipping };
}
