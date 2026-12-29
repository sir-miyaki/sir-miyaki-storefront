// Back-in-stock asks (GR-product-notify) and their one email (EM-back-in-stock).
// Server only.
//
// A shopper on a sold-out product leaves an email; when the owner's stock
// change takes that product from none to some, each open ask gets one email
// through the outbox and is marked sent, in one transaction, so it goes once.
//
// Privacy: only the email and when it was asked and sent are kept. Nothing
// here logs an email, and asking answers the same way whether the email had
// asked before or not, so the form can't show who asked.
import { prisma } from "@/lib/db";
import { formatRand } from "@/lib/plans";
import { hit, rateLimitEnabled, type Limit } from "@/lib/rate-limit";
import { StoreSubscribeSchema } from "@/lib/schemas";
import { publicUrl } from "@/lib/secret";
import { backInStockEmail } from "@/lib/email/shopper-emails";
import { activeProduct, loadStore, storefrontShows } from "./store";
import { isGroceryKind } from "./grocery";
import { JOIN_ERRORS, TOO_MANY } from "./subscribers";

/** The same room as the store's list form: roomy for people, tight for scripts. */
export const RESTOCK_LIMITS = {
  /** Asks from one address, across all stores. */
  perIp: { limit: 20, windowMs: 10 * 60_000 },
  /** Asks from one address to one store. */
  perIpStore: { limit: 5, windowMs: 10 * 60_000 },
  /** Asks to one store from everywhere. */
  perStore: { limit: 300, windowMs: 60 * 60_000 },
} satisfies Record<string, Limit>;

export const RESTOCK_ERRORS = { email: JOIN_ERRORS.email, closed: "This store isn't taking requests right now.", tooMany: TOO_MANY } as const;

/** Counts one ask from `ip` across all stores; checked before any store is looked up. */
export function restockIpAllowed(ip: string, now = Date.now()): boolean {
  if (!rateLimitEnabled()) return true;
  return hit(`restock:${ip}`, RESTOCK_LIMITS.perIp, now).ok;
}

function restockStoreAllowed(ip: string, storeId: string, now = Date.now()): boolean {
  if (!rateLimitEnabled()) return true;
  if (!hit(`restock:${ip}:${storeId}`, RESTOCK_LIMITS.perIpStore, now).ok) return false;
  return hit(`restock-store:${storeId}`, RESTOCK_LIMITS.perStore, now).ok;
}

export type RestockResult = { ok: true; email: string } | { ok: false; error: string };

/**
 * Saves one ask for the product with slug `productSlug` in the store `slug`.
 * The product is always looked up inside that store, so an id or slug from
 * another store is never asked about. `company` is the hidden honeypot field.
 */
export async function requestRestock(
  slug: string,
  productSlug: string,
  input: { email: string; company?: string },
  ip?: string,
): Promise<RestockResult> {
  const parsed = StoreSubscribeSchema.safeParse({ email: input.email });
  if (!parsed.success) return { ok: false, error: RESTOCK_ERRORS.email };
  const store = await loadStore(slug);
  if (!store || store.status !== "open" || !storefrontShows(store)) return { ok: false, error: RESTOCK_ERRORS.closed };
  const product = typeof productSlug === "string" && productSlug.length <= 80 ? await activeProduct(store.id, productSlug) : null;
  // Only the Grocery product page (GR-product-notify) asks, and only for a
  // product sold without sizes; anything else gets the same closed answer.
  if (!product || !isGroceryKind(store.kind) || product.sizes.length > 0) return { ok: false, error: RESTOCK_ERRORS.closed };
  if (ip !== undefined && !restockStoreAllowed(ip, store.id)) return { ok: false, error: RESTOCK_ERRORS.tooMany };
  const email = parsed.data.email;
  // A script filling the hidden field, or a product that is in stock, gets the
  // same answer and nothing is saved.
  if ((input.company ?? "").trim() !== "" || product.stock > 0) return { ok: true, email };
  // One open ask per email and product (a partial unique index): a repeat is skipped.
  await prisma.storeRestockRequest.createMany({ data: [{ storeId: store.id, productId: product.id, email }], skipDuplicates: true });
  return { ok: true, email };
}

/**
 * Sends EM-back-in-stock to everyone waiting on one product, once each: the
 * asks are marked sent and their emails queued in one transaction. Call it
 * after a stock change took the product from 0 to more than 0. Returns how
 * many were queued.
 */
export async function queueBackInStock(storeId: string, productId: string): Promise<number> {
  const product = await prisma.storeProduct.findFirst({
    where: { id: productId, storeId, active: true, stock: { gt: 0 } },
    select: { slug: true, name: true, priceCents: true, store: { select: { name: true, slug: true } } },
  });
  if (!product) return 0;
  const link = `${publicUrl()}/${product.store.slug}/p/${encodeURIComponent(product.slug)}`;
  const email = backInStockEmail({ storeName: product.store.name, productName: product.name, price: formatRand(product.priceCents), url: link }, publicUrl());
  return prisma.$transaction(async (tx) => {
    const asks = await tx.$queryRaw<{ id: string; email: string }[]>`
      UPDATE "StoreRestockRequest" SET "sentAt" = NOW()
      WHERE "productId" = ${productId} AND "storeId" = ${storeId} AND "sentAt" IS NULL
      RETURNING "id", "email"`;
    if (asks.length === 0) return 0;
    await tx.emailOutbox.createMany({
      data: asks.map((a) => ({
        to: a.email,
        storeId,
        kind: "back_in_stock",
        subject: email.subject,
        body: email.text,
        html: email.html,
        dedupeKey: `back_in_stock:${a.id}`,
      })),
      skipDuplicates: true,
    });
    return asks.length;
  });
}

/** queueBackInStock after an owner's save; a failure never fails the save. */
export async function backInStockAfterSave(storeId: string, productId: string): Promise<void> {
  try {
    await queueBackInStock(storeId, productId);
  } catch {
    console.error("[restock] not queued", { status: "failed" });
  }
}
