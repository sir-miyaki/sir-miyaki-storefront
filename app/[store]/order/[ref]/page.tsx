// A store order's status page in the original order confirmation design.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { clientIp, hit, LIMITS, rateLimitEnabled } from "@/lib/rate-limit";
import { loadOrder } from "@/lib/shop/order";
import { confirmOnReturn } from "@/lib/shop/paystack";
import { orderProvider } from "@/lib/store-payments";
import { loadStore } from "@/lib/shop/store";
import { SMButton } from "@/components/ui";
import { ClearCart } from "@/components/storefront/ClearCart";
import { OrderPanel } from "@/components/storefront/OrderPanel";
import { OrderSummary } from "@/components/storefront/OrderSummary";

export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false } };

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ store: string; ref: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { store: slug, ref } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  let order = await loadOrder(store.id, ref);
  if (!order) notFound();
  // Back from Paystack: ask Paystack how the payment went (its notice may not
  // have arrived yet). Limited per order and per visitor, so reloads can't
  // flood Paystack.
  // A paid order is checked again only for a trip Paystack names that isn't
  // the one that paid, so a second payment from another tab is logged for a refund.
  const settled = order.status === "paid" || order.status === "fulfilled";
  if ((order.status === "pending_payment" || settled) && orderProvider(order) === "paystack") {
    const ip = clientIp(await headers());
    const allowed =
      !rateLimitEnabled() ||
      (hit(`paystack-return:${order.id}`, LIMITS.paystackReturn).ok && hit(`paystack-return-ip:${ip}`, LIMITS.checkout).ok);
    // Paystack adds the trip's reference to the return address.
    const query = (await searchParams) ?? {};
    const named = [query.reference, query.trxref].find((v): v is string => typeof v === "string") ?? null;
    const outcome = allowed && (!settled || named) ? await confirmOnReturn(order.id, { reference: named, onlyNamed: settled }) : null;
    if (outcome && outcome.applied !== "none") order = (await loadOrder(store.id, ref)) ?? order;
  }
  const paid = order.status === "paid" || order.status === "fulfilled";
  const summary = <OrderSummary order={order} />;

  if (paid) {
    return (
      <>
        <ClearCart slug={store.slug} />
        <OrderPanel
          icon="check"
          kicker={<>Order {order.reference} · Paid</>}
          title="Thank you."
          actions={
            <SMButton variant="solid" size="lg" iconAfter="arrow_forward" href={`/${store.slug}/shop`}>
              Continue shopping
            </SMButton>
          }
          summary={summary}
        >
          {store.name} has your order and will be in touch about delivery. Keep your reference: {order.reference}.
        </OrderPanel>
      </>
    );
  }
  if (order.status === "pending_payment") {
    return (
      <OrderPanel
        icon="schedule"
        kicker={<>Order {order.reference} · Waiting</>}
        title="Waiting for PayFast"
        actions={
          <>
            <SMButton variant="solid" size="lg" href={`/${store.slug}/order/${order.reference}`}>
              Refresh
            </SMButton>
            <SMButton variant="outline" size="lg" href={`/${store.slug}/pay/${order.reference}`}>
              Haven&apos;t paid yet? Pay now
            </SMButton>
          </>
        }
        summary={summary}
      >
        PayFast is confirming your payment. This usually takes a few seconds.
      </OrderPanel>
    );
  }
  if (order.status === "failed") {
    return (
      <OrderPanel
        icon="close"
        kicker={<>Order {order.reference} · Not paid</>}
        title="The payment didn't go through"
        actions={
          <SMButton variant="solid" size="lg" iconAfter="arrow_forward" href={`/${store.slug}/cart`}>
            Back to your bag
          </SMButton>
        }
        summary={summary}
      >
        Nothing was taken for this order. You can try again from your bag.
      </OrderPanel>
    );
  }
  return (
    <OrderPanel
      icon={null}
      kicker={<>Order {order.reference} · Cancelled</>}
      title="This order was cancelled"
      actions={
        <SMButton variant="solid" size="lg" iconAfter="arrow_forward" href={`/${store.slug}`}>
          Back to the store
        </SMButton>
      }
      summary={summary}
    >
      If you still want these items, you can order them again from the store.
    </OrderPanel>
  );
}
