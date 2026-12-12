// Kgosi home (route `/`): what Kgosi is for, its values and the demo stores.
import { MarketingHome, type MarketingDemo } from "@/components/marketing/Home";
import { prisma } from "@/lib/db";

async function loadDemos(): Promise<MarketingDemo[]> {
  try {
    const stores = await prisma.store.findMany({
      where: { isDemo: true, status: "open" },
      orderBy: { name: "asc" },
      select: { slug: true, name: true, kind: true, tagline: true },
    });
    return stores.map((s) => ({ slug: s.slug, name: s.name, kind: s.kind, tagline: s.tagline ?? "" }));
  } catch {
    // The page still renders (without demos) if the database is unreachable.
    return [];
  }
}

export default async function HomePage() {
  return <MarketingHome demos={await loadDemos()} />;
}
