// A store's cart page: the original shop's cart page (CartPageView), reading the
// store's cart. The drawer is already mounted by the store's layout. A Grocery
// store draws its own bag page instead (GN-cart and its states, step 8).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { activeProducts, loadStore, storeAisles } from "@/lib/shop/store";
import { CartPageView } from "@/app/cart/CartPageView";
import { GroceryBag } from "@/components/storefront/GroceryBag";
import { aislesHref, groceryItem, isCategoryShelfKind, isShelfKind, popularChips, shelfBase } from "@/lib/shop/grocery";
import { GROCERY_SHOWN } from "@/lib/shop/grocery-shown";
import { bagDeliveryTime } from "@/lib/shop/bag-delivery-time";
import { bagBuyAgain } from "@/lib/shop/buy-again-data";
import { getShopper } from "@/lib/shop/shopper-auth";
import { checkBagAction } from "./bag-action";
import { shelfLook, shelfToHref } from "@/lib/shop/shelf-looks";
import { buyAgainPath } from "@/lib/shop/buy-again";

/** A Categories store's empty bag line: no drawing gives one, so the Grocery
 *  line without its food words (an undrawn stand-in). */
const SHELF_EMPTY_BODY = "Nothing in here yet.";

export const metadata: Metadata = { title: "Cart" };

export default async function CartPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  // A Categories store (step 16) draws HD-bag on the same bag page.
  if (isShelfKind(store.kind)) {
    const shelf = isCategoryShelfKind(store.kind);
    const base = shelfBase(store.kind);
    const [products, aisles, deliveryTime, shopper] = await Promise.all([activeProducts(store.id), storeAisles(store.id), bagDeliveryTime(store), getShopper(store.slug)]);
    // GN-cart's Buy again row: a signed-in shopper with paid orders in this store only.
    const buyAgain = shopper && !shelf ? await bagBuyAgain(store.id, store.slug, shopper.id) : null;
    // GR-cart-empty's "Start with" chips: the store's first three groups, by name.
    const startWith = popularChips(store.slug, products.map((p) => groceryItem(p, aisles)), base)
      .slice(1, 4)
      .map((c) => ({ label: c.label.replace(/ \(\d+\)$/, ""), href: c.href }));
    return (
      <GroceryBag
        slug={store.slug} check={checkBagAction} startWith={startWith} showRecipes={!shelf && GROCERY_SHOWN.heroRecipes}
        shopHref={aislesHref(store.slug, base)} emptyBody={shelf ? SHELF_EMPTY_BODY : undefined}
        deliveryTime={deliveryTime} buyAgain={buyAgain}
        giftLook={giftLookOf(store.slug, store.kind, aisles)}
        timeLabel={shelfLook(store.kind)?.bag?.timeLabel}
        buyAgainHref={shelfLook(store.kind)?.buyAgain ? buyAgainPath(store.slug) : null}
      />
    );
  }
  return <CartPageView withDrawer={false} />;
}


/** A gift store's bag parts (step 16, GF-bag, TY-bag), or null. */
function giftLookOf(slug: string, kind: string, aisles: { id: string; name: string }[]) {
  const gift = shelfLook(kind)?.gift;
  if (!gift) return null;
  return {
    bagTick: gift.bagTick,
    arrivalLink: { label: gift.arrivalLink.label, href: shelfToHref(slug, gift.arrivalLink.to, aisles) },
    giftHref: `/${slug}/gift`,
  };
}
