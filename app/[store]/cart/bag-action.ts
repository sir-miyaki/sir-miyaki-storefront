"use server";
// The Grocery bag's check (and HD-bag's on a Categories store, step 16) (GN-cart, GR-cart-soldout, GR-cart-fewer): the
// browser sends only the product ids, sizes and quantities it keeps; prices,
// stock, names and delivery come from the database, as they are now.
import { headers } from "next/headers";
import { clientIp, hit, rateLimitEnabled } from "@/lib/rate-limit";
import { sanitizeCart } from "@/lib/shop/cart";
import { MAX_SENT, checkBag, sanitizeSaved, type BagProduct, type BagRow } from "@/lib/shop/bag";
import { activeProducts, loadStore, storeAisles, storefrontShows } from "@/lib/shop/store";
import { groceryItem, isCategoryShelfKind, isShelfKind } from "@/lib/shop/grocery";
import { splitVariant, variantFacts, variantValues } from "@/lib/shop/variant";
import { bagKicker } from "@/lib/shop/unit-line";
import { PLACEHOLDER_IMAGE, productHref } from "@/lib/shop/view";
import { safeImageSrc } from "@/lib/shop/theme";
import { packBagLine } from "@/lib/shop/pack";
import { shelfLook } from "@/lib/shop/shelf-looks";

const BAG_PER_IP = { limit: 240, windowMs: 10 * 60_000 };
// One address checking one store: a shopper's bag changes often, a script's more.
const BAG_PER_STORE = { limit: 120, windowMs: 10 * 60_000 };

export interface BagCheck {
  rows: BagRow[];
  saved: BagRow[];
  deliveryCents: number;
  freeFromCents: number | null;
  collectionOn: boolean;
  /** HD-bag (step 16): the big-item fee and the delivery times for small and
   *  big items; null and "" on a store that sets none (Grocery). */
  /** True on a Categories store (HD-bag's delivery row words). */
  shelf: boolean;
  /** PT-bag's extras (step 16): "R95 each." under a line of more than one,
   *  and "Only 4 left" on a saved line when few are left. */
  bagExtras?: boolean;
  /** PT-bag's "R95 each." under a line of more than one. */
  eachLine?: boolean;
  bigItemFeeCents: number | null;
  smallItemDays: string;
  bigItemDays: string;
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
  if (!store || !isShelfKind(store.kind) || !storefrontShows(store)) return null;
  const shelf = isCategoryShelfKind(store.kind);
  const own = shelfLook(store.kind);
  const [products, aisles] = await Promise.all([activeProducts(store.id), storeAisles(store.id)]);
  const bagProducts: BagProduct[] = products.map((p) => {
    // Every pick the product offers (a size, a colour or both), each with its
    // own stock and price as the store has them now (lib/shop/variant.ts).
    const picks = variantValues(p).flatMap((v) => {
      const facts = variantFacts(p, v);
      return facts ? [{ v, ...facts }] : [];
    });
    const sizeOf = (v: string) => p.sizes.find((z) => z.label === splitVariant(v).size);
    // PT-bag: a pack's line ("500 g · R190 per kg"), a bag size's ("7 kg ·
    // R78.43 per kg"), the short names and the line's picks.
    const pack = shelf ? packBagLine(p.priceCents, p.packGrams) : null;
    const sized = shelf && p.sizes.some((z) => z.grams);
    return {
      id: p.id,
      name: own?.bag?.shortNames ? p.shortName || p.name : p.name,
      href: productHref(store.slug, p.slug),
      image: safeImageSrc(p.imageUrl) ?? PLACEHOLDER_IMAGE,
      kicker: shelf ? pack || p.bagLine || p.cardLine || groceryItem(p, aisles).group : bagKicker(groceryItem(p, aisles).group, p),
      priceCents: p.priceCents,
      hasSizes: p.sizes.length > 0,
      stockBySize: Object.fromEntries(picks.map((k) => [k.v, k.stock])),
      priceBySize: Object.fromEntries(picks.map((k) => [k.v, k.priceCents])),
      // HD-bag's line for a pick: "Large · Blush clay · H 32 cm".
      ...(sized
        ? { kickerBySize: Object.fromEntries(picks.map((k) => [k.v, packBagLine(k.priceCents, sizeOf(k.v)?.grams) ?? splitVariant(k.v).size])) }
        : shelf && picks.some((k) => k.v !== "")
          ? { kickerBySize: Object.fromEntries(picks.map((k) => [k.v, [splitVariant(k.v).size, splitVariant(k.v).colour, sizeOf(k.v)?.detail ?? ""].filter(Boolean).join(" · ")])) }
          : {}),
      ...(own?.product?.sellOut && p.sizes.length > 0 ? { asksSellOut: true } : {}),
      ...(own?.product?.sellOut && p.remindWeeks ? { remindWeeks: p.remindWeeks } : {}),
      // PH-bag: the phones a line fits, for its fit line.
      ...(own?.phones ? { fits: p.fits, fitNote: p.fitNote } : {}),
      ...(shelf && p.bigItem ? { bigItem: true, shortName: p.shortName } : {}),
    };
  });
  const saved = sanitizeSaved(rawSaved).map((s) => ({ ...s, qty: 1 }));
  return {
    rows: checkBag(sanitizeCart(rawLines), bagProducts),
    saved: checkBag(saved, bagProducts),
    deliveryCents: store.deliveryCents,
    freeFromCents: store.freeDeliveryFromCents,
    collectionOn: store.collectionOn,
    shelf,
    bagExtras: !!own?.bag,
    eachLine: !!own?.bag?.eachLine,
    bigItemFeeCents: shelf ? (store.bigItemFeeCents ?? null) : null,
    smallItemDays: shelf ? store.smallItemDays : "",
    bigItemDays: shelf ? store.bigItemDays : "",
  };
}
