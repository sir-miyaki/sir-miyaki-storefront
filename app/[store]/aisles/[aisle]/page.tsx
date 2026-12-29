// One aisle of a Grocery store (design GA-aisle), with ?sub=<id> for a
// sub-aisle chip. An aisle that isn't this store's is not found.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeParam, loadStore, storeAisles } from "@/lib/shop/store";
import { isGroceryKind } from "@/lib/shop/grocery";
import { groceryShelf } from "@/lib/shop/grocery-data";
import { GroceryAisle } from "@/components/storefront/GroceryAisle";

type Params = Promise<{ store: string; aisle: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

async function find(params: Params) {
  const { store: slug, aisle: raw } = await params;
  const store = await loadStore(slug);
  const id = decodeParam(raw);
  if (!store || !isGroceryKind(store.kind) || !id) return null;
  const aisle = (await storeAisles(store.id)).find((a) => a.id === id);
  return aisle ? { store, aisle } : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const found = await find(params);
  return found ? { title: found.aisle.name } : {};
}

export default async function StoreAislePage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const found = await find(params);
  if (!found) notFound();
  const { store, aisle } = found;
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const raw = (await searchParams).sub;
  const subParam = typeof raw === "string" ? raw : null;
  const sub = aisle.subs.some((s) => s.id === subParam) ? subParam : null;
  const { items } = await groceryShelf(store.id);
  return <GroceryAisle slug={store.slug} isDemo={store.isDemo} aisle={aisle} items={items} sub={sub} />;
}
