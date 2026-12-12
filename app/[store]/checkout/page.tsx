import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { storeTakesOrders } from "@/lib/billing";
import { storeMerchant } from "@/lib/store-pay";
import { activeProducts, loadStore } from "@/lib/shop/store";
import { CheckoutForm } from "@/components/storefront/CheckoutForm";
import styles from "@/components/storefront/storefront.module.css";
import { checkoutAction } from "./actions";

export const metadata: Metadata = { title: "Checkout" };

export default async function CheckoutPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const open = storeTakesOrders(store, store.subscription) && storeMerchant(store).creds !== null;
  if (!open) {
    return (
      <>
        <h1 className={styles.h1}>Checkout</h1>
        <p className={styles.notice}>This store isn&apos;t taking orders yet.</p>
        <a className={styles.btn} href={`/${store.slug}`}>
          Back to the store
        </a>
      </>
    );
  }
  const products = await activeProducts(store.id);
  return (
    <>
      <h1 className={styles.h1}>Checkout</h1>
      <CheckoutForm
        slug={store.slug}
        products={products}
        deliveryCents={store.deliveryCents}
        action={checkoutAction.bind(null, store.slug)}
      />
    </>
  );
}
