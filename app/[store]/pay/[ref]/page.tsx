import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { storeTakesOrders } from "@/lib/billing";
import { storeMerchant } from "@/lib/store-pay";
import { loadOrder, orderPayForm } from "@/lib/shop/order";
import { loadStore } from "@/lib/shop/store";
import { AutoSubmit } from "@/components/storefront/AutoSubmit";
import { OrderSummary } from "@/components/storefront/OrderSummary";
import styles from "@/components/storefront/storefront.module.css";

export const metadata: Metadata = { title: "Pay", robots: { index: false, follow: false } };

export default async function PayPage({ params }: { params: Promise<{ store: string; ref: string }> }) {
  const { store: slug, ref } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const order = await loadOrder(store.id, ref);
  if (!order) notFound();
  if (order.status !== "pending_payment") redirect(`/${store.slug}/order/${order.reference}`);

  const creds = storeMerchant(store).creds;
  const open = creds !== null && storeTakesOrders(store, store.subscription);
  const form = open ? orderPayForm(creds, store, order) : null;

  return (
    <div className={styles.columns}>
      <section>
        <h1 className={styles.h1}>Pay for your order</h1>
        {form ? (
          <>
            <p>We&apos;re sending you to PayFast to pay securely. If nothing happens, press the button.</p>
            <form id="payfast-form" action={form.action} method="post">
              {form.fields.map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
              ))}
              <button type="submit" className={styles.btnPrimary}>
                Pay with PayFast
              </button>
            </form>
            <AutoSubmit formId="payfast-form" onceKey={order.reference} />
            {store.isDemo ? (
              <p className={`${styles.small} ${styles.muted}`}>Demo store: PayFast&apos;s test mode, nothing is charged.</p>
            ) : null}
          </>
        ) : (
          <p className={styles.notice}>This store isn&apos;t taking payments right now. Please try again later.</p>
        )}
      </section>
      <OrderSummary order={order} />
    </div>
  );
}
