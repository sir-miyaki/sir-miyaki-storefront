// Reads a Categories store's sets (server only): each set's pieces that the
// store still shows, as cards, in the set's order. A set whose pieces are all
// hidden is left out.
import { prisma } from "@/lib/db";
import { safeImageSrc } from "./theme";
import type { GroceryItem } from "./grocery";
import type { ShelfSet } from "./shelf-sets";

/** The most sets a store page reads. */
const MAX_SETS = 20;

export async function storeSets(storeId: string, items: GroceryItem[]): Promise<ShelfSet[]> {
  const rows = await prisma.storeSet.findMany({
    where: { storeId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    take: MAX_SETS,
    select: {
      slug: true,
      name: true,
      teaser: true,
      description: true,
      deliveryTitle: true,
      deliveryText: true,
      imageUrl: true,
      items: { orderBy: { sortOrder: "asc" }, select: { productId: true, detail: true } },
    },
  });
  const byId = new Map(items.map((i) => [i.id, i]));
  return rows
    .map(({ items: pieces, imageUrl, ...set }) => ({
      ...set,
      image: safeImageSrc(imageUrl),
      items: pieces.flatMap((p) => {
        const item = byId.get(p.productId);
        return item ? [{ item, detail: p.detail }] : [];
      }),
    }))
    .filter((s) => s.items.length > 0);
}
