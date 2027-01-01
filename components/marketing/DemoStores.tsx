// The demo stores section of the Kgosi home page, read from the database.
// The home route streams it in behind DemoStoreGridSkeleton, so the rest of
// the page never waits on the database.
import { prisma } from "@/lib/db";
import { DemoStoreGrid, type MarketingDemo } from "./DemoStoreGrid";

/**
 * Demo stores the Kgosi home page doesn't list yet. The Grocery demo (step 6)
 * isn't on the approved Kgosi home drawing; it joins the list when the Kgosi
 * site's step puts it there (build list, Temporary links). The new demo
 * stores (step 16) stay off it too until step 17.
 */
export const DEMOS_NOT_ON_HOME = ["kgosi-demo-grocery", "kgosi-demo-home-decor", "kgosi-demo-handmade-gifts", "kgosi-demo-kids-toys", "kgosi-demo-pet-supplies", "kgosi-demo-phone-accessories"] as const;

export async function loadDemos(): Promise<MarketingDemo[]> {
  try {
    const stores = await prisma.store.findMany({
      where: { isDemo: true, status: "open", slug: { notIn: [...DEMOS_NOT_ON_HOME] } },
      orderBy: { name: "asc" },
      select: {
        slug: true,
        name: true,
        kind: true,
        tagline: true,
        logoUrl: true,
        // The first two product photos show on the card, as on a product card.
        products: {
          where: { active: true, imageUrl: { not: null } },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          take: 2,
          select: { imageUrl: true },
        },
      },
    });
    return stores.map((s) => {
      const photos = s.products.map((p) => p.imageUrl).filter((u): u is string => !!u);
      return {
        slug: s.slug,
        name: s.name,
        kind: s.kind,
        tagline: s.tagline ?? "",
        image: photos[0] ?? s.logoUrl ?? undefined,
        hoverImage: photos[1],
      };
    });
  } catch {
    // The page still renders (without demos) if the database is unreachable.
    return [];
  }
}

export async function DemoStores() {
  return <DemoStoreGrid demos={await loadDemos()} />;
}
