// A set of pieces that go together on a Categories store (step 16, design
// HD-set). A set that isn't this store's, or whose pieces are all hidden, is
// not found.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeParam, loadStore } from "@/lib/shop/store";
import { aisleHref, aislesHref, isCategoryShelfKind } from "@/lib/shop/grocery";
import { groceryShelf } from "@/lib/shop/grocery-data";
import { storeSets } from "@/lib/shop/shelf-sets-data";
import { ShelfSet } from "@/components/storefront/ShelfSet";

type Params = Promise<{ store: string; set: string }>;

/** HD-set draws three cards under "More pieces". */
const MORE = 3;

async function find(params: Params) {
  const { store: slug, set: raw } = await params;
  const store = await loadStore(slug);
  const setSlug = decodeParam(raw);
  if (!store || !isCategoryShelfKind(store.kind) || !setSlug) return null;
  if (store.status !== "open") return { store, set: null, items: [], shopHref: "" };
  const { aisles, items } = await groceryShelf(store.id);
  const set = (await storeSets(store.id, items)).find((s) => s.slug === setSlug);
  const shopHref = aisles[0] ? aisleHref(store.slug, aisles[0].id, null, "categories") : aislesHref(store.slug, "categories");
  return set ? { store, set, items, shopHref } : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const found = await find(params);
  return found?.set ? { title: found.set.name } : {};
}

export default async function StoreSetPage({ params }: { params: Params }) {
  const found = await find(params);
  if (!found) notFound();
  const { store, set, items, shopHref } = found;
  // A store on hold shows the layout's break page instead.
  if (!set) return null;
  const inSet = new Set(set.items.map((i) => i.item.id));
  const more = items.filter((i) => !inSet.has(i.id)).slice(0, MORE);
  return <ShelfSet slug={store.slug} set={set} more={more} shopHref={shopHref} />;
}
