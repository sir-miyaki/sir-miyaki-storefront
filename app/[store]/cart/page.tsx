import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { storeTakesOrders } from "@/lib/billing";
import { storeMerchant } from "@/lib/store-pay";
import { activeProducts, loadStore } from "@/lib/shop/store";
import { CartView } from "@/components/storefront/CartView";
import styles from "@/components/storefront/storefront.module.css";

export const metadata: Metadata = { title: "Cart" };

export default async function CartPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const products = await activeProducts(store.id);
  const canCheckout = storeTakesOrders(store, store.subscription) && storeMerchant(store).creds !== null;
  return (
    <>
      <h1 className={styles.h1}>Your cart</h1>
      <CartView slug={store.slug} products={products} deliveryCents={store.deliveryCents} canCheckout={canCheckout} />
    </>
  );
}
