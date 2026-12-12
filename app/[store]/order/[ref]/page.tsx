import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadOrder } from "@/lib/shop/order";
import { loadStore } from "@/lib/shop/store";
import { ClearCart } from "@/components/storefront/ClearCart";
import { OrderSummary } from "@/components/storefront/OrderSummary";
import styles from "@/components/storefront/storefront.module.css";

export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false } };

export default async function OrderPage({ params }: { params: Promise<{ store: string; ref: string }> }) {
  const { store: slug, ref } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const order = await loadOrder(store.id, ref);
  if (!order) notFound();
  const paid = order.status === "paid" || order.status === "fulfilled";

  return (
    <div className={styles.columns}>
      <section>
        {paid ? (
          <>
            <ClearCart slug={store.slug} />
            <h1 className={styles.h1}>Paid, thank you</h1>
            <p>
              {store.name} has your order and will be in touch about delivery. Keep your reference: {order.reference}.
            </p>
          </>
        ) : order.status === "pending_payment" ? (
          <>
            <h1 className={styles.h1}>Waiting for PayFast to confirm your payment</h1>
            <p>This usually takes a few seconds.</p>
            <div className={styles.btnRow}>
              <a className={styles.btnPrimary} href={`/${store.slug}/order/${order.reference}`}>
                Refresh
              </a>
              <a className={styles.btn} href={`/${store.slug}/pay/${order.reference}`}>
                Haven&apos;t paid yet? Pay now
              </a>
            </div>
          </>
        ) : order.status === "failed" ? (
          <>
            <h1 className={styles.h1}>The payment didn&apos;t go through</h1>
            <p>Nothing was taken for this order. You can try again from your cart.</p>
            <a className={styles.btnPrimary} href={`/${store.slug}/cart`}>
              Back to cart
            </a>
          </>
        ) : (
          <>
            <h1 className={styles.h1}>This order was cancelled</h1>
            <p>If you still want these items, you can order them again from the store.</p>
            <a className={styles.btnPrimary} href={`/${store.slug}`}>
              Back to the store
            </a>
          </>
        )}
      </section>
      <OrderSummary order={order} />
    </div>
  );
}
