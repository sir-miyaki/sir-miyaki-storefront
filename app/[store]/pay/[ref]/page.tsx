// Sends the shopper to the payment company's hosted page to pay for an order,
// in the original order confirmation design. PayFast orders get the PayFast
// form; Paystack orders go straight to Paystack's checkout (lib/shop/paystack.ts).
// The card is only ever typed on that company's page; the order counts as paid
// only when the company confirms it (lib/shop/itn.ts, lib/shop/paystack.ts).
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { storeTakesOrders } from "@/lib/billing";
import { clientIp, hit, LIMITS, rateLimitEnabled } from "@/lib/rate-limit";
import { storeMerchant } from "@/lib/store-pay";
import { loadOrder, orderPayForm } from "@/lib/shop/order";
import { startPaystackPayment } from "@/lib/shop/paystack";
import { orderProvider } from "@/lib/store-payments";
import { loadStore } from "@/lib/shop/store";
import { SMButton } from "@/components/ui";
import { SMIcon } from "@/components/ui/SMIcon";
import { AutoSubmit } from "@/components/storefront/AutoSubmit";
import { OrderPanel } from "@/components/storefront/OrderPanel";
import { OrderSummary } from "@/components/storefront/OrderSummary";
import { PayPanel, panelStyles } from "@/components/storefront/grocery-checkout/GroceryPayPanels";
import { isGroceryKind } from "@/lib/shop/grocery";
import { reopenFailedOrder } from "@/lib/shop/payment-failed";

export const metadata: Metadata = { title: "Pay", robots: { index: false, follow: false } };

function SMIconLock() {
  return <SMIcon name="lock" size={16} />;
}

export default async function PayPage({ params }: { params: Promise<{ store: string; ref: string }> }) {
  const { store: slug, ref } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  let order = await loadOrder(store.id, ref);
  if (!order) notFound();
  const grocery = isGroceryKind(store.kind) && orderProvider(order) === "payfast";
  // GR-failed's "Try again on PayFast": a Grocery order whose payment failed
  // waits for payment again (its payment-failed email is taken back).
  if (grocery && order.status === "failed" && storeTakesOrders(store, store.subscription)) {
    if (await reopenFailedOrder({ id: order.id, storeId: store.id })) order = (await loadOrder(store.id, ref)) ?? order;
  }
  if (order.status !== "pending_payment") redirect(`/${store.slug}/order/${order.reference}`);

  const takesOrders = storeTakesOrders(store, store.subscription);
  // Each load may ask Paystack about earlier trips, so loads are limited per
  // order and per visitor.
  if (orderProvider(order) === "paystack" && takesOrders) {
    const ip = clientIp(await headers());
    const allowed =
      !rateLimitEnabled() || (hit(`paystack-start:${order.id}`, LIMITS.paystackStart).ok && hit(`paystack-start-ip:${ip}`, LIMITS.checkout).ok);
    const started = allowed ? await startPaystackPayment(store, order) : ({ ok: false, reason: "busy" } as const);
    if (started.ok) redirect(started.checkoutUrl);
    if (started.reason === "paid" || started.reason === "not_waiting") redirect(`/${store.slug}/order/${order.reference}`);
  }

  const creds = orderProvider(order) === "payfast" ? storeMerchant(store).creds : null;
  const form = creds !== null && takesOrders ? orderPayForm(creds, store, order, { grocery }) : null;
  if (grocery && form) {
    // GR-pay (canvas 2, approved).
    return (
      <PayPanel
        icon="lock"
        kicker={`Order ${order.reference} · Secure payment`}
        title="Pay on PayFast"
        order={order}
        actions={
          <form id="payfast-form" action={form.action} method="post" className={panelStyles.form}>
            {form.fields.map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            <button type="submit" className={`${panelStyles.b} ${panelStyles.lg} ${panelStyles.solid}`}>
              <SMIconLock />
              Pay with PayFast
            </button>
          </form>
        }
        after={
          <a href={`/${store.slug}/order/${order.reference}?cancelled=1`} className={panelStyles.linkPlain}>
            Changed your mind? Cancel payment and keep your bag
          </a>
        }
      >
        We&apos;re sending you to PayFast to pay securely. If nothing happens, press the button.
        {store.isDemo ? " Demo store: PayFast's test mode, nothing is charged." : ""}
        <AutoSubmit formId="payfast-form" onceKey={order.reference} />
      </PayPanel>
    );
  }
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
