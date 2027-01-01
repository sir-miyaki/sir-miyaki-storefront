// The menu's "Sets" on a Categories store (HD-home draws it leading straight
// to HD-set): the store's first set. No page lists every set yet (undrawn).
import { notFound, redirect } from "next/navigation";
import { loadStore } from "@/lib/shop/store";
import { isCategoryShelfKind } from "@/lib/shop/grocery";
import { groceryShelf } from "@/lib/shop/grocery-data";
import { setHref } from "@/lib/shop/shelf-sets";
import { storeSets } from "@/lib/shop/shelf-sets-data";

export default async function StoreSetsPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store || !isCategoryShelfKind(store.kind)) notFound();
  if (store.status !== "open") return null;
  const { items } = await groceryShelf(store.id);
  const [first] = await storeSets(store.id, items);
  if (!first) notFound();
  redirect(setHref(store.slug, first.slug));
}
