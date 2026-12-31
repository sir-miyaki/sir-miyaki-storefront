// GN-buyagain's reads (server only). A shopper's orders are the ones placed
// while they were signed in to this store (StoreOrder.shopperId, set from the
// session at checkout), and only those a verified payment confirmed count:
// status paid or fulfilled with paidAt set. Another store's orders and another
// shopper's never match, as both ids are in the query.
import { prisma } from "@/lib/db";
import { activeProducts, storeAisles } from "./store";
import { groceryItem } from "./grocery";
import { availableFor } from "./view";
import { safeImageSrc } from "./theme";
import { formatRand } from "@/lib/plans";
import { perKgLine } from "./pack";
import { joinVariant, splitVariant, variantFacts } from "./variant";
import { unitLine } from "./unit-line";
import { buyAgainPath, buyAgainView, type BoughtOrder, type BuyAgainView, type ShelfProduct } from "./buy-again";

/** Order statuses a verified payment leads to. */
export const PAID_STATUSES = ["paid", "fulfilled"] as const;

/** The most paid orders read for the page, newest first. */
export const MAX_ORDERS = 200;

export async function paidOrders(storeId: string, shopperId: string): Promise<BoughtOrder[]> {
  const rows = await prisma.storeOrder.findMany({
    where: { storeId, shopperId, status: { in: [...PAID_STATUSES] }, paidAt: { not: null } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MAX_ORDERS,
    select: { createdAt: true, lines: { select: { productId: true, size: true, qty: true, remind: true } } },
  });
  return rows.map((r) => ({ placedAt: r.createdAt, lines: r.lines }));
}

/** Every product on sale in the store now, as GN-buyagain reads it. With
 *  `byCategory` (PT-buyagain) the tabs group by category, a size's own price
 *  and price per kg show, and a reorder reminder's weeks come along. */
export async function groceryShelf(storeId: string, byCategory = false): Promise<ShelfProduct[]> {
  const [products, aisles] = await Promise.all([activeProducts(storeId), storeAisles(storeId)]);
  return products.map((p) => {
    const item = groceryItem(p, aisles);
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      priceCents: p.priceCents,
      compareAtCents: p.compareAtCents,
      soldBy: p.soldBy,
      unitAmount: p.unitAmount,
      unitApprox: p.unitApprox,
      image: safeImageSrc(p.imageUrl),
      stockOf: (size: string) => availableFor(p, size),
      group: byCategory ? (aisles.find((a) => a.id === item.aisleId)?.name ?? item.group) : item.group,
      icon: aisles.find((a) => a.id === item.aisleId)?.icon ?? "grocery",
      ...(byCategory
        ? {
            priceOf: (size: string) => variantFacts(p, size)?.priceCents ?? p.priceCents,
            unitOf: (size: string) => {
              const z = p.sizes.find((x) => x.label === splitVariant(size).size);
              return perKgLine(variantFacts(p, size)?.priceCents ?? p.priceCents, z ? z.grams : p.packGrams) ?? unitLine(p);
            },
            remindWeeks: p.remindWeeks,
            remindName: p.crumbName || p.shortName || p.name,
            inStockSize: (size: string) => {
              const bought = p.sizes.find((x) => x.label === splitVariant(size).size);
              if (!bought?.grams) return null;
              return p.sizes.find((x) => x.label !== bought.label && x.grams && availableFor(p, joinVariant(x.label, splitVariant(size).colour)) > 0)?.label ?? null;
            },
          }
        : {}),
    };
  });
}

export async function buyAgainFor(storeId: string, shopperId: string, byCategory = false): Promise<BuyAgainView> {
  const [orders, shelf] = await Promise.all([paidOrders(storeId, shopperId), groceryShelf(storeId, byCategory)]);
  return buyAgainView(orders, shelf);
}

/** How many products GN-cart's Buy again row draws. */
export const BAG_ROW_MAX = 3;

/** GN-cart's Buy again row: the most bought products that can be added now,
 *  or null when the shopper has no paid orders here (no row). */
export async function bagBuyAgain(storeId: string, storeSlug: string, shopperId: string) {
  const view = await buyAgainFor(storeId, shopperId);
  if (view.items.length === 0) return null;
  const items = view.items
    .filter((i) => !i.soldOut)
    .slice(0, BAG_ROW_MAX)
    .map((i) => ({
      productId: i.productId,
      size: i.size,
      name: i.name,
      line: i.unit ? `${formatRand(i.priceCents)} · ${i.unit}` : formatRand(i.priceCents),
      image: i.image,
      icon: i.icon,
      stock: i.stock,
    }));
  return { href: buyAgainPath(storeSlug), items };
}
