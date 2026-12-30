// A store's cart page: the original shop's cart page (CartPageView), reading the
// store's cart. The drawer is already mounted by the store's layout. A Grocery
// store draws its own bag page instead (GN-cart and its states, step 8).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { activeProducts, loadStore, storeAisles } from "@/lib/shop/store";
import { CartPageView } from "@/app/cart/CartPageView";
import { GroceryBag } from "@/components/storefront/GroceryBag";
import { groceryItem, isGroceryKind, popularChips } from "@/lib/shop/grocery";
import { GROCERY_SHOWN } from "@/lib/shop/grocery-shown";
import { bagDeliveryTime } from "@/lib/shop/bag-delivery-time";
import { bagBuyAgain } from "@/lib/shop/buy-again-data";
import { getShopper } from "@/lib/shop/shopper-auth";
import { checkBagAction } from "./bag-action";

export const metadata: Metadata = { title: "Cart" };

export default async function CartPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  if (isGroceryKind(store.kind)) {
    const [products, aisles, deliveryTime, shopper] = await Promise.all([activeProducts(store.id), storeAisles(store.id), bagDeliveryTime(store), getShopper(store.slug)]);
    // GN-cart's Buy again row: a signed-in shopper with paid orders in this store only.
    const buyAgain = shopper ? await bagBuyAgain(store.id, store.slug, shopper.id) : null;
    // GR-cart-empty's "Start with" chips: the store's first three groups, by name.
    const startWith = popularChips(store.slug, products.map((p) => groceryItem(p, aisles)))
      .slice(1, 4)
      .map((c) => ({ label: c.label.replace(/ \(\d+\)$/, ""), href: c.href }));
    return (
      <GroceryBag
        slug={store.slug} check={checkBagAction} startWith={startWith} showRecipes={GROCERY_SHOWN.heroRecipes}
        deliveryTime={deliveryTime} buyAgain={buyAgain}
      />
    );
  }
  return <CartPageView withDrawer={false} />;
}

