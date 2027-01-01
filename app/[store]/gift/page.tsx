// A gift store's gift page (step 16): GF-gift's "Make it a gift" (wrapping
// and the card) or TY-gift's "Find a gift by age", as the store's kind draws
// it. Any other store has no such page.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { safeImageSrc } from "@/lib/shop/theme";
import { activeProducts, loadStore } from "@/lib/shop/store";
import { shelfLook, shelfToHref } from "@/lib/shop/shelf-looks";
import { groceryShelf } from "@/lib/shop/grocery-data";
import { defaultWrap } from "@/lib/shop/gift";
import { variantFacts, variantValues } from "@/lib/shop/variant";
import { GiftWrapPage } from "@/components/storefront/gift/GiftWrapPage";
import { GiftFinder, type FinderItem } from "@/components/storefront/gift/GiftFinder";

type Params = Promise<{ store: string }>;

async function find(params: Params) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  const gift = store ? shelfLook(store.kind)?.gift : undefined;
  return store && gift && store.giftMessageMax > 0 ? { store, gift } : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const found = await find(params);
  if (!found) return {};
  return { title: found.gift.page === "finder" ? "Gift finder" : "Make it a gift" };
}

export default async function GiftPage({ params }: { params: Params }) {
  const found = await find(params);
  if (!found) notFound();
  const { store, gift } = found;
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const wraps = await prisma.storeGiftWrap.findMany({ where: { storeId: store.id }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true, line: true, priceCents: true } });
  if (gift.page === "wrap") {
    return <GiftWrapPage slug={store.slug} wraps={wraps} messageMax={store.giftMessageMax} messageWords={gift.messageLabel} note={store.giftNote} photo={safeImageSrc(store.heroImageUrl)} />;
  }
  const [{ aisles, items }, products] = await Promise.all([groceryShelf(store.id), activeProducts(store.id)]);
  const byId = new Map(products.map((p) => [p.id, p]));
  // Each toy adds its first pick that can be bought (TY-gift's train: Numbers 0 to 5).
  const finder: FinderItem[] = items.flatMap((i) => {
    const p = byId.get(i.id);
    if (!p) return [];
    const pick = variantValues(p).find((v) => (variantFacts(p, v)?.stock ?? 0) > 0);
    if (pick === undefined) return [];
    const facts = variantFacts(p, pick)!;
    return [{ ...i, price: facts.priceCents, pick, shortName: p.shortName || p.name, stockForPick: facts.stock }];
  });
  const wrap = defaultWrap(wraps);
  return (
    <GiftFinder
      slug={store.slug}
      items={finder}
      wrap={wrap ? { id: wrap.id, priceCents: wrap.priceCents } : null}
      messageMax={store.giftMessageMax}
      messageWords={gift.messageLabel}
      note={store.giftNote}
      allHref={shelfToHref(store.slug, { first: true }, aisles)}
    />
  );
}
