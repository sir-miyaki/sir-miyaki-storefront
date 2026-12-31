// PH-phones (step 16, canvas 2, 1440 and 390): a phone accessories store's
// My phones page. The phones live only in the visitor's browser; the page
// reads the store's own phone list and its products from the server. Any
// other kind of store is a 404; a store on hold draws nothing (the layout
// shows its break page).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadStore } from "@/lib/shop/store";
import { aisleHref, aislesHref } from "@/lib/shop/grocery";
import { groceryShelf } from "@/lib/shop/grocery-data";
import { shelfLook } from "@/lib/shop/shelf-looks";
import { PhonesPage } from "@/components/storefront/phones/Phones";

export const metadata: Metadata = { title: "My phones", robots: { index: false } };

export default async function StorePhonesPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  const look = store ? shelfLook(store.kind) : null;
  if (!store || !look?.phones) notFound();
  if (store.status !== "open") return null;
  const { aisles, items } = await groceryShelf(store.id);
  const first = (look.firstCategory ? aisles.find((a) => a.name === look.firstCategory) : null) ?? aisles[0];
  return (
    <PhonesPage
      setup={{ slug: store.slug, models: store.phoneModels, isDemo: store.isDemo }}
      items={items}
      shopHref={first ? aisleHref(store.slug, first.id, null, "categories") : aislesHref(store.slug, "categories")}
    />
  );
}
