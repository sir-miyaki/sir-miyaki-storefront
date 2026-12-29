// What the Grocery store's pages need beyond the shared product fields: how
// each product is sold (for the price per kilo or litre) and its sub-aisle.
// Server only.
import { prisma } from "@/lib/db";
import { AISLE_KINDS } from "./wording";
import { categoryLabel, productHref, toSMProduct, type ViewProduct } from "./view";
import { unitPriceLine } from "./unit-price";
import type { PublicProduct } from "./store";

/** True for a store whose pages are the Grocery template (GA-*, GR-*). */
export function isGrocery(kind: string | null | undefined): boolean {
  return !!kind && AISLE_KINDS.includes(kind.trim());
}

export interface GroceryExtra {
  soldBy: string;
  sub: string | null;
}

/** soldBy and the sub-aisle name of the store's own products, by id. */
export async function groceryExtras(storeId: string, ids: string[]): Promise<Map<string, GroceryExtra>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.storeProduct.findMany({
    where: { storeId, id: { in: ids } },
    select: { id: true, soldBy: true, subCategory: { select: { name: true } } },
  });
  return new Map(rows.map((r) => [r.id, { soldBy: r.soldBy, sub: r.subCategory?.name ?? null }]));
}

/** The small line over a product's name, and under it on cards: the sub-aisle, else the aisle. */
export function groceryKicker(p: Pick<PublicProduct, "category">, extra: GroceryExtra | undefined): string {
  return extra?.sub ?? categoryLabel(p.category);
}

/** A card in the small grid. With `withUnit`, "Fruit · R180/kg" under the name
 *  (GR-wishlist); "More from the store" on GA-product shows "Fruit" alone. */
export function groceryCard(slug: string, p: PublicProduct & ViewProduct, extra: GroceryExtra | undefined, withUnit = true) {
  const unit = withUnit && unitPriceLine({ priceCents: p.priceCents, soldBy: extra?.soldBy ?? "each", name: p.name, description: p.description });
  const kicker = groceryKicker(p, extra);
  return { item: toSMProduct(p), href: productHref(slug, p.slug), kicker: unit ? (kicker ? `${kicker} · ${unit}` : unit) : kicker };
}
