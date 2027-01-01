// The demo stores section of the Kgosi home page, read from the database.
// The home route streams it in behind DemoStoreGridSkeleton, so the rest of
// the page never waits on the database.
import { prisma } from "@/lib/db";
import { DemoStoreGrid, type MarketingDemo } from "./DemoStoreGrid";

/**
 * The demo stores on the Kgosi home page, in the order the approved home
 * drawing (second canvas KW-home-grid) lists them. Grocery joins the three
 * older demos there (step 17).
 */
export const HOME_DEMO_ORDER = ["kgosi-demo-streetwear", "kgosi-demo-bakery", "kgosi-demo-beauty", "kgosi-demo-grocery"] as const;

/**
 * Demo stores the Kgosi home page doesn't list: the five step 16 stores are on
 * no approved drawing of the home's demo list yet.
 */
export const DEMOS_NOT_ON_HOME = ["kgosi-demo-home-decor", "kgosi-demo-handmade-gifts", "kgosi-demo-kids-toys", "kgosi-demo-pet-supplies", "kgosi-demo-phone-accessories"] as const;

export async function loadDemos(): Promise<MarketingDemo[]> {
  try {
    const stores = await prisma.store.findMany({
      where: { isDemo: true, status: "open", slug: { in: [...HOME_DEMO_ORDER] } },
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
    const rank = (slug: string) => (HOME_DEMO_ORDER as readonly string[]).indexOf(slug);
    const ordered = [...stores].sort((a, b) => rank(a.slug) - rank(b.slug));
    return ordered.map((s) => {
      const photos = s.products.map((p) => p.imageUrl).filter((u): u is string => !!u);
      return {
        slug: s.slug,
        name: s.name,
        kind: homeKind(s.kind),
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

// The Kgosi home groups the Grocery demo under Food, as drawn; the store keeps its own kind.
const HOME_KIND_LABELS: Record<string, string> = { Grocery: "Food" };
export function homeKind(kind: string): string {
  return HOME_KIND_LABELS[kind] ?? kind;
}

export async function DemoStores() {
  return <DemoStoreGrid demos={await loadDemos()} />;
}
