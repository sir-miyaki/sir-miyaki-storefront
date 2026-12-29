// Discount code words and sums (GR-checkout-code). Pure and client-safe;
// lib/shop/discount.ts checks codes on the server.

export const CODE_RE = /^[A-Z0-9]{3,20}$/;
/** A code never takes off more than this share. */
export const MAX_PERCENT = 90;

/** Upper case, no spaces; null when it can't be a code. */
export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 40) return null;
  const code = raw.replace(/\s+/g, "").toUpperCase();
  return CODE_RE.test(code) ? code : null;
}

/** What a code takes off the items, in whole rand, rounded down, never more
 *  than the items cost. */
export function discountCents(subtotalCents: number, percentOff: number): number {
  const pct = Math.max(0, Math.min(MAX_PERCENT, Math.floor(percentOff)));
  const off = Math.floor((subtotalCents * pct) / 100 / 100) * 100;
  return Math.max(0, Math.min(subtotalCents, off));
}

/** Not drawn: a wrong, expired or used code (listed as undrawn). */
export const CODE_ERROR = "That code doesn’t work.";

/** "WELCOME10 applied: 10% off". */
export function appliedLine(code: string, percentOff: number): string {
  return `${code} applied: ${percentOff}% off`;
}
