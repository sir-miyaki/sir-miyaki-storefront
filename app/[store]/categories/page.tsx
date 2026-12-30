// A Categories store's All categories page on the Grocery template (step 16,
// design HD-categories). Grocery's own page is /aisles; other kinds have none.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadStore } from "@/lib/shop/store";
import { isCategoryShelfKind } from "@/lib/shop/grocery";
import { groceryShelf } from "@/lib/shop/grocery-data";
import { GroceryAisles } from "@/components/storefront/GroceryAisles";

export const metadata: Metadata = { title: "All categories" };

export default async function StoreCategoriesPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store || !isCategoryShelfKind(store.kind)) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const { aisles, items } = await groceryShelf(store.id);
  return <GroceryAisles slug={store.slug} isDemo={store.isDemo} aisles={aisles} items={items} kind={store.kind} />;
}
