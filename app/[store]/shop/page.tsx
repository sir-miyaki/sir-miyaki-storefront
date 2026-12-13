// A store's Collection page in the original shop's design (components/storefront/StoreCollection).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { activeProducts, loadStore } from "@/lib/shop/store";
import { storeCategories, toSMProduct } from "@/lib/shop/view";
import { StoreCollection } from "@/components/storefront/StoreCollection";

export const metadata: Metadata = { title: "Shop" };

export default async function StoreShopPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const products = await activeProducts(store.id);
  const categories = storeCategories(products)
    .filter((c) => c.value !== "all")
    .map((c) => c.label);
  return <StoreCollection slug={store.slug} products={products.map(toSMProduct)} categories={categories} />;
}
