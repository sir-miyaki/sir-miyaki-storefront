// Sends the shopper to PayFast's hosted page to pay for an order, in the
// original order confirmation design. The card is only ever typed on PayFast's
// page; the order counts as paid only when PayFast confirms it (lib/shop/itn.ts).
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { storeTakesOrders } from "@/lib/billing";
import { storeMerchant } from "@/lib/store-pay";
import { loadOrder, orderPayForm } from "@/lib/shop/order";
import { loadStore } from "@/lib/shop/store";
import { SMButton } from "@/components/ui";
import { AutoSubmit } from "@/components/storefront/AutoSubmit";
import { OrderPanel } from "@/components/storefront/OrderPanel";
import { OrderSummary } from "@/components/storefront/OrderSummary";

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
  const summary = <OrderSummary order={order} />;

  if (!form) {
    return (
      <OrderPanel icon={null} kicker={<>Order {order.reference}</>} title="Payments are paused" summary={summary}>
        This store isn&apos;t taking payments right now. Please try again later.
      </OrderPanel>
    );
  }
  return (
    <OrderPanel
      icon="lock"
      kicker={<>Order {order.reference} · Secure payment</>}
      title="Pay on PayFast"
      actions={
        <form id="payfast-form" action={form.action} method="post">
          {form.fields.map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <SMButton type="submit" variant="solid" size="lg" iconAfter="lock">
            Pay with PayFast
          </SMButton>
        </form>
      }
      summary={summary}
    >
      We&apos;re sending you to PayFast to pay securely. If nothing happens, press the button.
      {store.isDemo ? " Demo store: PayFast's test mode, nothing is charged." : ""}
      <AutoSubmit formId="payfast-form" onceKey={order.reference} />
    </OrderPanel>
  );
}
