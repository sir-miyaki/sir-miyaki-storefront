// Kgosi — Checkout / Order assembly (spec 0008).
// Turns a validated checkout payload into a confirmed Order with
// server-recomputed totals, a final per-variant stock re-check, and drop-phase
// enforcement (BACKEND.md §2, §3.2/3.3/3.4). The catalogue is the single source
// of truth: client-sent prices/totals are never trusted. POPIA (§3.7): only
// fulfilment data is persisted — no card data ever touches the server (PayFast
// is the gateway boundary, stubbed here).

import type { Prisma } from "@prisma/client";
import prisma from "./db";
import { cartTotals, deliveryOptionFor } from "./shipping";
import { type DeliveryOption } from "./delivery";
import { isProductSoldOut, validateStock } from "./stock";
import { isPurchasable } from "./drops";
import type { CheckoutPayload } from "./schemas";

/** Order shape returned to the client (BACKEND.md §1/§2 `Order`). */
export interface OrderResponseLine {
  id: string;
  productId: string;
  name: string;
  size: string;
  qty: number;
  price: number; // unit price ZAR, snapshotted at purchase time
  image: string;
}

export interface OrderResponse {
  id: string; // "SM-…"
  contact: { email: string; phone: string };
  ship: {
    first: string;
    last: string;
    addr: string;
    city: string;
    code: string;
    province: string;
  };
  delivery: DeliveryOption;
  items: OrderResponseLine[];
  subtotal: number;
  shipping: number;
  total: number;
  status: "confirmed" | "processing" | "shipped" | "delivered" | "cancelled";
  createdAt: string;
}

export type CheckoutResult =
  | { ok: true; order: OrderResponse }
  | { ok: false; code: string; message: string; status: number; details?: unknown };

/** Minimal Order row + relations as we read them back for serialization. */
type OrderWithItems = Prisma.OrderGetPayload<{ include: { items: true } }>;

/** Map a persisted Order row into the §2 Order response shape. */
export function serializeOrder(order: OrderWithItems): OrderResponse {
  return {
    id: order.id,
    contact: { email: order.contactEmail, phone: order.contactPhone },
    ship: {
      first: order.shipFirst,
      last: order.shipLast,
      addr: order.shipAddr,
      city: order.shipCity,
      code: order.shipCode,
      province: order.shipProvince,
    },
    delivery: {
      id: order.deliveryId as DeliveryOption["id"],
      label: order.deliveryLabel,
      note: order.deliveryNote,
      price: order.deliveryPrice,
    },
    items: order.items.map((l) => ({
      id: l.id,
      productId: l.productId,
      name: l.name,
      size: l.size,
      qty: l.qty,
      price: l.price,
      image: l.image,
    })),
    subtotal: order.subtotal,
    shipping: order.shipping,
    total: order.total,
    status: order.status,
    createdAt: order.createdAt.toISOString(),
  };
}

/**
 * Order id: "SM-" + 10 characters of Crockford base32 (no I, L, O or U, so ids
 * read cleanly over the phone), drawn from the crypto RNG. 32^10 ≈ 10^15 possible ids, so ids can't be
 * guessed or enumerated (the old 5-digit Math.random ids could be). 256 is a
 * multiple of 32, so every letter is equally likely.
 */
export const ORDER_ID_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export function generateOrderId(): string {
  const bytes = new Uint8Array(10);
  globalThis.crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += ORDER_ID_ALPHABET[b % 32];
  return "SM-" + out;
}

/**
 * Validate + recompute + persist a checkout into a confirmed Order.
 *
 * Server-side guarantees (never trust the client):
 *  - prices/subtotal/shipping/total are recomputed from DB prices + the chosen
 *    DELIVERY_OPTS entry (§3.2);
 *  - drop-phase + product-level sold-out gate (§3.3/§3.4);
 *  - each line's qty is re-validated against current Variant.stock (§3.4);
 *  - order create + OrderLine snapshot + stock decrement happen in ONE
 *    transaction, so a stale-stock failure rolls back with no partial order.
 *
 * `customerId` (optional) associates the order with a logged-in customer;
 * guest checkout is allowed (Order.customerId is nullable).
 */
export async function createCheckout(
  payload: CheckoutPayload,
  customerId?: string | null
): Promise<CheckoutResult> {
  // Resolve the chosen delivery option from the shared source of truth.
  const deliveryOpt = deliveryOptionFor(payload.delivery);
  if (!deliveryOpt) {
    return {
      ok: false,
      code: "VALIDATION",
      message: `Unknown delivery option "${payload.delivery}".`,
      status: 400,
    };
  }

  // Load every referenced product (with variants + drop) in one query.
  const productIds = Array.from(new Set(payload.items.map((i) => i.id)));
  const products = await prisma.product.findMany({
    where: { id: { in: productIds } },
    include: {
      variants: { select: { id: true, size: true, stock: true } },
      drop: { select: { status: true, target: true } },
    },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  // Resolve each line against the catalogue: existence, purchasability, stock.
  // We also track the per-variant decrement so we can apply it transactionally.
  interface ResolvedLine {
    productId: string;
    variantId: string;
    name: string;
    size: string;
    qty: number;
    price: number; // authoritative catalogue price
    image: string;
    currentStock: number;
  }
  const resolved: ResolvedLine[] = [];

  for (const item of payload.items) {
    const product = byId.get(item.id);
    if (!product) {
      return {
        ok: false,
        code: "NOT_FOUND",
        message: `Product "${item.id}" not found.`,
        status: 404,
      };
    }

    // Drop-phase + product-level sold-out gate (§3.3 / §3.4).
    const soldOut = product.soldOut || isProductSoldOut(product.variants);
    if (!isPurchasable({ soldOut }, product.drop ?? null)) {
      return {
        ok: false,
        code: "NOT_PURCHASABLE",
        message: `"${product.name}" can't be purchased right now.`,
        status: 409,
        details: { productId: product.id },
      };
    }

    const variant = product.variants.find((v) => v.size === item.size);
    const check = validateStock({ size: item.size, qty: item.qty }, product.variants);
    if (!check.ok || !variant) {
      const message =
        check.reason === "no_variant"
          ? `Size "${item.size}" is not available for "${product.name}".`
          : check.reason === "sold_out"
          ? `Size "${item.size}" of "${product.name}" is sold out.`
          : `Only ${check.available} left in size "${item.size}" of "${product.name}".`;
      const code =
        check.reason === "no_variant"
          ? "NOT_FOUND"
          : check.reason === "sold_out"
          ? "SOLD_OUT"
          : "INSUFFICIENT_STOCK";
      return {
        ok: false,
        code,
        message,
        status: check.reason === "no_variant" ? 404 : 409,
        details: { productId: product.id, size: item.size, available: check.available, requested: item.qty },
      };
    }

    resolved.push({
      productId: product.id,
      variantId: variant.id,
      name: product.name,
      size: item.size,
      qty: item.qty,
      price: product.price, // never the client's price
      image: product.image,
      currentStock: variant.stock,
    });
  }

  // Recompute totals from authoritative prices + chosen delivery option (§3.2).
  const totals = cartTotals(
    resolved.map((l) => ({ price: l.price, qty: l.qty })),
    payload.delivery
  );

  // Persist atomically: create order + lines, decrement each variant's stock.
  // A concurrent sell-out is caught by the conditional updateMany (count === 0
  // → throw → rollback), so no partial order is ever committed.
  try {
    const created = await prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          id: generateOrderId(),
          contactEmail: payload.contact.email,
          contactPhone: payload.contact.phone,
          shipFirst: payload.ship.first,
          shipLast: payload.ship.last,
          shipAddr: payload.ship.addr,
          shipCity: payload.ship.city,
          shipCode: payload.ship.code,
          shipProvince: payload.ship.province,
          deliveryId: deliveryOpt.id,
          deliveryLabel: deliveryOpt.label,
          deliveryNote: deliveryOpt.note,
          deliveryPrice: deliveryOpt.price,
          subtotal: totals.subtotal,
          shipping: totals.shipping,
          total: totals.total,
          status: "confirmed",
          customerId: customerId ?? null,
          items: {
            create: resolved.map((l) => ({
              name: l.name,
              size: l.size,
              qty: l.qty,
              price: l.price,
              image: l.image,
              productId: l.productId,
            })),
          },
        },
        include: { items: true },
      });

      // Decrement stock with an optimistic guard: only update rows that still
      // have enough stock. If another order drained it between our read and
      // here, count === 0 and we abort (transaction rolls back).
      for (const l of resolved) {
        const res = await tx.variant.updateMany({
          where: { id: l.variantId, stock: { gte: l.qty } },
          data: { stock: { decrement: l.qty } },
        });
        if (res.count === 0) {
          throw new StaleStockError(l.productId, l.size);
        }
      }

      return order;
    });

    return { ok: true, order: serializeOrder(created) };
  } catch (err) {
    if (err instanceof StaleStockError) {
      return {
        ok: false,
        code: "SOLD_OUT",
        message: `Size "${err.size}" sold out before the order could be confirmed.`,
        status: 409,
        details: { productId: err.productId, size: err.size },
      };
    }
    throw err;
  }
}

/** Signals a mid-transaction stock shortfall so the whole order rolls back. */
class StaleStockError extends Error {
  constructor(public productId: string, public size: string) {
    super(`stale stock for ${productId} ${size}`);
    this.name = "StaleStockError";
  }
}
