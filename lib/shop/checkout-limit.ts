// The per-visitor limit on placing orders, shared by the checkout and the
// delivery-time checks (GN-slot's Keep this time, the checkout's kept time),
// which count bookings in the database on every call.
import { clientIp, hit, rateLimitEnabled } from "@/lib/rate-limit";

// Roomy for people (many shoppers can share one mobile address), tight for scripts.
export const CHECKOUT_PER_IP = { limit: 60, windowMs: 10 * 60_000 };

/** Whether this visitor may make another `kind` call now (each kind has its own count). */
export function checkoutIpAllowed(kind: "store-checkout" | "store-slot", requestHeaders: Headers): boolean {
  if (!rateLimitEnabled()) return true;
  return hit(`${kind}:${clientIp(requestHeaders)}`, CHECKOUT_PER_IP).ok;
}
