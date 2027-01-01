// A Categories store's All categories page on the Grocery template (step 16,
// design HD-categories). Grocery's own page is /aisles; other kinds have none.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadStore } from "@/lib/shop/store";
import { isCategoryShelfKind } from "@/lib/shop/grocery";
import { groceryShelf } from "@/lib/shop/grocery-data";
import { GroceryAisles } from "@/components/storefront/GroceryAisles";
import { PhoneBar } from "@/components/storefront/phones/Phones";
import { shelfLook } from "@/lib/shop/shelf-looks";

export const metadata: Metadata = { title: "All categories" };

export default async function StoreCategoriesPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store || !isCategoryShelfKind(store.kind)) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const { aisles, items } = await groceryShelf(store.id);
  // PH-categories: the "Shopping for" bar over the page.
  const top = shelfLook(store.kind)?.phones ? <PhoneBar setup={{ slug: store.slug, models: store.phoneModels, isDemo: store.isDemo }} /> : null;
  return <GroceryAisles slug={store.slug} isDemo={store.isDemo} aisles={aisles} items={items} kind={store.kind} top={top} />;
}
