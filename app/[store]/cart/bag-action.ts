"use server";
// The Grocery bag's check (GN-cart, GR-cart-soldout, GR-cart-fewer): the
// browser sends only the product ids, sizes and quantities it keeps; prices,
// stock, names and delivery come from the database, as they are now.
import { headers } from "next/headers";
import { clientIp, hit, rateLimitEnabled } from "@/lib/rate-limit";
import { sanitizeCart } from "@/lib/shop/cart";
import { MAX_SENT, checkBag, sanitizeSaved, type BagProduct, type BagRow } from "@/lib/shop/bag";
import { activeProducts, loadStore, storeAisles, storefrontShows } from "@/lib/shop/store";
import { groceryItem, isGroceryKind } from "@/lib/shop/grocery";
import { bagKicker } from "@/lib/shop/unit-line";
import { PLACEHOLDER_IMAGE, productHref } from "@/lib/shop/view";
import { safeImageSrc } from "@/lib/shop/theme";

const BAG_PER_IP = { limit: 240, windowMs: 10 * 60_000 };
// One address checking one store: a shopper's bag changes often, a script's more.
const BAG_PER_STORE = { limit: 120, windowMs: 10 * 60_000 };

export interface BagCheck {
  rows: BagRow[];
  saved: BagRow[];
  deliveryCents: number;
  freeFromCents: number | null;
  collectionOn: boolean;
}

/** Prices and checks the bag (and the saved-for-later list) for a Grocery store; null when it can't. */
export async function checkBagAction(slug: unknown, rawLines: unknown, rawSaved: unknown): Promise<BagCheck | null> {
  if (typeof slug !== "string" || slug.length > 60) return null;
  if (Array.isArray(rawLines) && rawLines.length > MAX_SENT) return null;
  if (Array.isArray(rawSaved) && rawSaved.length > MAX_SENT) return null;
  if (rateLimitEnabled()) {
    const ip = clientIp(await headers());
    if (!hit(`store-bag:${ip}`, BAG_PER_IP).ok || !hit(`store-bag:${ip}:${slug}`, BAG_PER_STORE).ok) return null;
  }
  const store = await loadStore(slug);
  if (!store || !isGroceryKind(store.kind) || !storefrontShows(store)) return null;
  const [products, aisles] = await Promise.all([activeProducts(store.id), storeAisles(store.id)]);
  const bagProducts: BagProduct[] = products.map((p) => ({
    id: p.id,
    name: p.name,
    href: productHref(store.slug, p.slug),
    image: safeImageSrc(p.imageUrl) ?? PLACEHOLDER_IMAGE,
    kicker: bagKicker(groceryItem(p, aisles).group, p),
    priceCents: p.priceCents,
    hasSizes: p.sizes.length > 0,
    stockBySize: p.sizes.length > 0 ? Object.fromEntries(p.sizes.map((s) => [s.label, s.stock])) : { "": p.stock },
  }));
  const saved = sanitizeSaved(rawSaved).map((s) => ({ ...s, qty: 1 }));
  return {
    rows: checkBag(sanitizeCart(rawLines), bagProducts),
    saved: checkBag(saved, bagProducts),
    deliveryCents: store.deliveryCents,
    freeFromCents: store.freeDeliveryFromCents,
    collectionOn: store.collectionOn,
  };
}
