// A store's Wishlist page in the original shop's design
// (components/storefront/StoreWishlist). The products are read from the server
// on every visit; the browser keeps only which ones the shopper saved.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { activeProducts, loadStore, storeAisles } from "@/lib/shop/store";
import { productHref, toSMProduct } from "@/lib/shop/view";
import { StoreWishlist } from "@/components/storefront/StoreWishlist";
import { GroceryWishlist } from "@/components/storefront/GroceryWishlist";
import { aislesHref, groceryItem, isGroceryKind } from "@/lib/shop/grocery";

export const metadata: Metadata = { title: "Wishlist" };

export default async function StoreWishlistPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const products = await activeProducts(store.id);
  if (isGroceryKind(store.kind)) {
    const aisles = await storeAisles(store.id);
    // "Fruit · R180/kg" under each name, from the shared unit line.
    const cards = products.map((p) => ({ item: toSMProduct(p), href: productHref(store.slug, p.slug), kicker: groceryItem(p, aisles).kicker }));
    return <GroceryWishlist slug={store.slug} cards={cards} shopHref={aislesHref(store.slug)} />;
  }
  return <StoreWishlist slug={store.slug} products={products.map(toSMProduct)} />;
}
