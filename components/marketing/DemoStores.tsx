// The demo stores section of the Kgosi home page, read from the database.
// The home route streams it in behind DemoStoreGridSkeleton, so the rest of
// the page never waits on the database.
import { prisma } from "@/lib/db";
import { DemoStoreGrid, type MarketingDemo } from "./DemoStoreGrid";

export async function loadDemos(): Promise<MarketingDemo[]> {
  try {
    const stores = await prisma.store.findMany({
      where: { isDemo: true, status: "open" },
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
