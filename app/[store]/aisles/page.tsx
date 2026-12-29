// A Grocery store's All aisles page (design GA-aisles). Other store kinds have
// no aisle pages yet.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadStore } from "@/lib/shop/store";
import { isGroceryKind } from "@/lib/shop/grocery";
import { groceryShelf } from "@/lib/shop/grocery-data";
import { GroceryAisles } from "@/components/storefront/GroceryAisles";

export const metadata: Metadata = { title: "All aisles" };

export default async function StoreAislesPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store || !isGroceryKind(store.kind)) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const { aisles, items } = await groceryShelf(store.id);
  return <GroceryAisles slug={store.slug} isDemo={store.isDemo} aisles={aisles} items={items} />;
}
