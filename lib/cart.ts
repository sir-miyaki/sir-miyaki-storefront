// Sir Miyaki — server-side cart (spec 0007).
// The 0002 schema intentionally has NO Cart model: a cart is stateless and
// fully recomputed from the catalogue on every request (BACKEND.md §2). We
// persist only the line *identities* (productId + size + qty) in a session
// cookie; price, stock and totals are ALWAYS resolved server-side from the DB,
// so client-sent prices are never trusted.
//
// Rules enforced here (BACKEND.md §3):
//   §3.6 de-dupe — lines keyed by `productId + "-" + size`; adding the same
//                  product+size increments qty instead of creating a new line.
//   §3.4 inventory — per-Variant stock; reject over-stock / sold-out sizes.
//   §3.3 drop phase — a soldout/upcoming product is not purchasable.
//   §3.2 shipping — totals recomputed via lib/shipping (free >=R1500 else R95).

import prisma from "./db";
import { cartTotals, type CartTotals } from "./shipping";
import { isProductSoldOut, validateStock } from "./stock";
import { isPurchasable } from "./drops";

/** Cookie holding the cart line identities for a session. */
export const CART_COOKIE = "sm_cart";

/** The line-key for de-dupe: productId + "-" + size (BACKEND.md §3.6). */
export const lineKey = (productId: string, size: string) => `${productId}-${size}`;

/** A stored cart line — identity + qty only; price is resolved from the DB. */
export interface StoredLine {
  /** Stable line id = `${productId}-${size}` (also the de-dupe key + :lineId). */
  id: string;
  productId: string;
  size: string;
  qty: number;
}

/** A resolved cart line returned in the API response (§1 CartLine shape). */
export interface CartResponseLine {
  id: string; // line id (productId-size)
  productId: string;
  name: string;
  size: string;
  qty: number;
  price: number; // unit price from the catalogue
  image: string;
}

export interface CartResponse extends CartTotals {
  lines: CartResponseLine[];
}

/** Parse the cart cookie value into stored lines. Tolerates a missing/garbage
 *  cookie by returning an empty cart. */
export function parseCart(raw: string | undefined): StoredLine[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data
      .filter(
        (l): l is StoredLine =>
          l &&
          typeof l.productId === "string" &&
          typeof l.size === "string" &&
          typeof l.qty === "number" &&
          l.qty > 0
      )
      .map((l) => ({
        id: lineKey(l.productId, l.size),
        productId: l.productId,
        size: l.size,
        qty: Math.floor(l.qty),
      }));
  } catch {
    return [];
  }
}

/** Serialize stored lines back into the cookie value. */
export function serializeCart(lines: StoredLine[]): string {
  return JSON.stringify(
    lines.map((l) => ({ productId: l.productId, size: l.size, qty: l.qty }))
  );
}

/**
 * Recompute the full cart response from stored line identities:
 *  - resolves each line's unit price + name + image from the catalogue (DB),
 *  - drops lines whose product/variant no longer exists,
 *  - clamps each line's qty to the current variant stock,
 *  - recomputes subtotal / shipping / total via lib/shipping.
 * Returns the response plus the (possibly clamped) stored lines so callers can
 * persist the reconciled cart back to the cookie.
 *
 * Default delivery is "standard" — the cart shows free-ship progress toward
 * R1500 (spec 0007 contract). Checkout (spec 0008) picks the real delivery opt.
 */
export async function buildCart(
  stored: StoredLine[],
  deliveryId = "standard"
): Promise<{ response: CartResponse; lines: StoredLine[] }> {
  if (stored.length === 0) {
    return {
      response: { lines: [], ...cartTotals([], deliveryId) },
      lines: [],
    };
  }

  const products = await prisma.product.findMany({
    where: { id: { in: stored.map((l) => l.productId) } },
    include: { variants: { select: { size: true, stock: true } } },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  const reconciled: StoredLine[] = [];
  const responseLines: CartResponseLine[] = [];

  for (const line of stored) {
    const product = byId.get(line.productId);
    if (!product) continue; // product vanished from catalogue → drop the line

    const variant = product.variants.find((v) => v.size === line.size);
    if (!variant || variant.stock <= 0) continue; // size sold out → drop the line

    const qty = Math.min(line.qty, variant.stock); // clamp to available stock
    reconciled.push({ id: line.id, productId: line.productId, size: line.size, qty });
    responseLines.push({
      id: line.id,
      productId: product.id,
      name: product.name,
      size: line.size,
      qty,
      price: product.price, // authoritative catalogue price
      image: product.image,
    });
  }

  const totals = cartTotals(responseLines, deliveryId);
  return { response: { lines: responseLines, ...totals }, lines: reconciled };
}

export type AddResult =
  | { ok: true; lines: StoredLine[] }
  | { ok: false; code: string; message: string; status: number; details?: unknown };

/**
 * Add (or increment) a line. Enforces drop-phase + per-variant stock against
 * the *resulting* qty (existing qty in cart + requested). De-dupes on the
 * line key so the same product+size increments rather than duplicates (§3.6).
 */
export async function addLine(
  stored: StoredLine[],
  add: { productId: string; size: string; qty: number }
): Promise<AddResult> {
  const product = await prisma.product.findUnique({
    where: { id: add.productId },
    include: {
      variants: { select: { size: true, stock: true } },
      drop: { select: { status: true, target: true } },
    },
  });

  if (!product) {
    return { ok: false, code: "NOT_FOUND", message: `Product "${add.productId}" not found.`, status: 404 };
  }

  // Drop-phase + product-level sold-out gate (§3.3 / §3.4).
  const soldOut = product.soldOut || isProductSoldOut(product.variants);
  const purchasable = isPurchasable({ soldOut }, product.drop ?? null);
  if (!purchasable) {
    return {
      ok: false,
      code: "NOT_PURCHASABLE",
      message: "This piece can't be purchased right now.",
      status: 409,
    };
  }

  const key = lineKey(add.productId, add.size);
  const existing = stored.find((l) => l.id === key);
  const resultingQty = (existing?.qty ?? 0) + add.qty;

  // Per-variant stock check against the resulting total qty (§3.4).
  const check = validateStock({ size: add.size, qty: resultingQty }, product.variants);
  if (!check.ok) {
    const message =
      check.reason === "no_variant"
        ? `Size "${add.size}" is not available for this product.`
        : check.reason === "sold_out"
        ? `Size "${add.size}" is sold out.`
        : `Only ${check.available} left in size "${add.size}".`;
    const code = check.reason === "no_variant" ? "NOT_FOUND" : check.reason === "sold_out" ? "SOLD_OUT" : "INSUFFICIENT_STOCK";
    return { ok: false, code, message, status: 409, details: { available: check.available, requested: resultingQty } };
  }

  const next = existing
    ? stored.map((l) => (l.id === key ? { ...l, qty: resultingQty } : l))
    : [...stored, { id: key, productId: add.productId, size: add.size, qty: add.qty }];

  return { ok: true, lines: next };
}

export type PatchResult = AddResult;

/**
 * Set a line's qty (PATCH). qty 0 removes the line. Re-checks per-variant stock
 * against the new qty.
 */
export async function setLineQty(
  stored: StoredLine[],
  lineId: string,
  qty: number
): Promise<PatchResult> {
  const existing = stored.find((l) => l.id === lineId);
  if (!existing) {
    return { ok: false, code: "NOT_FOUND", message: `Cart line "${lineId}" not found.`, status: 404 };
  }

  if (qty === 0) {
    return { ok: true, lines: stored.filter((l) => l.id !== lineId) };
  }

  const product = await prisma.product.findUnique({
    where: { id: existing.productId },
    include: { variants: { select: { size: true, stock: true } } },
  });
  if (!product) {
    // Product gone → just drop the line.
    return { ok: true, lines: stored.filter((l) => l.id !== lineId) };
  }

  const check = validateStock({ size: existing.size, qty }, product.variants);
  if (!check.ok) {
    const message =
      check.reason === "no_variant"
        ? `Size "${existing.size}" is not available for this product.`
        : check.reason === "sold_out"
        ? `Size "${existing.size}" is sold out.`
        : `Only ${check.available} left in size "${existing.size}".`;
    const code = check.reason === "no_variant" ? "NOT_FOUND" : check.reason === "sold_out" ? "SOLD_OUT" : "INSUFFICIENT_STOCK";
    return { ok: false, code, message, status: 409, details: { available: check.available, requested: qty } };
  }

  return { ok: true, lines: stored.map((l) => (l.id === lineId ? { ...l, qty } : l)) };
}

/** Remove a line (DELETE). Idempotent — removing a missing line is a no-op. */
export function removeLine(stored: StoredLine[], lineId: string): StoredLine[] {
  return stored.filter((l) => l.id !== lineId);
}
