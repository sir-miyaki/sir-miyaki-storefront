// A store's Wishlist page in the original shop's design
// (components/storefront/StoreWishlist). The products are read from the server
// on every visit; the browser keeps only which ones the shopper saved.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { activeProducts, loadStore } from "@/lib/shop/store";
import { toSMProduct } from "@/lib/shop/view";
import { StoreWishlist } from "@/components/storefront/StoreWishlist";
import { GroceryWishlist } from "@/components/storefront/GroceryWishlist";
import { groceryCard, groceryExtras, isGrocery } from "@/lib/shop/grocery";

export const metadata: Metadata = { title: "Wishlist" };

export default async function StoreWishlistPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const products = await activeProducts(store.id);
  if (isGrocery(store.kind)) {
    const extras = await groceryExtras(store.id, products.map((p) => p.id));
    const cards = products.map((p) => groceryCard(store.slug, p, extras.get(p.id)));
    return <GroceryWishlist slug={store.slug} cards={cards} shopHref={`/${store.slug}/shop`} />;
  }
  return <StoreWishlist slug={store.slug} products={products.map(toSMProduct)} />;
}
