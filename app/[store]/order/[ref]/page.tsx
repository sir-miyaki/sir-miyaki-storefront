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
import { CollectCard, PanelLink, PayPanel, panelStyles } from "@/components/storefront/grocery-checkout/GroceryPayPanels";
import { PendingRefresh } from "@/components/storefront/grocery-checkout/PendingRefresh";
import { isGroceryKind } from "@/lib/shop/grocery";
import { arrivesLine } from "@/lib/shop/slots";
import { SMIcon } from "@/components/ui/SMIcon";
import { tryAgainAction } from "./actions";
import { collectFromLine, openLine, orderPlacedLine } from "@/lib/dashboard/collection";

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
  if (isGroceryKind(store.kind) && orderProvider(order) === "payfast") {
    const query = (await searchParams) ?? {};
    return groceryView(store, order, paid, query);
  }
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

type ShownOrder = NonNullable<Awaited<ReturnType<typeof loadOrder>>>;

/** A Grocery store's order states (canvas 2, approved): GN-order (or
 *  GR-order-collect for an order to collect, step 11) only once
 *  PayFast's verified notice marked the order paid; GR-pending while it
 *  waits; GR-cancelled when the shopper came back from cancelling; GR-failed
 *  when PayFast said the payment failed. */
function groceryView(
  store: { slug: string; isDemo: boolean; name: string; collectionWhere: string; collectionWhen: string; collectionReadyIn: string },
  order: ShownOrder,
  paid: boolean,
  query: Record<string, string | string[] | undefined>,
) {
  const kick = (word: string) => `Order ${order.reference} · ${word}`;
  const payHref = `/${store.slug}/pay/${order.reference}`;
  const bagHref = `/${store.slug}/cart`;
  if (paid) {
    const when =
      order.slotDate && order.slotStartMinute !== null && order.slotEndMinute !== null
        ? ` Your order arrives ${arrivesLine(order.slotDate, order.slotStartMinute, order.slotEndMinute, new Date())}.`
        : "";
    const open = openLine(store.collectionWhen);
    const card = order.collect ? (
      <CollectCard
        place={collectFromLine(store.name, store.collectionWhere)}
        open={`${open ? `${open} ` : ""}Bring your order number, ${order.reference}.`}
      />
    ) : null;
    return (
      <>
        <ClearCart slug={store.slug} />
        <PayPanel
          icon="check"
          kicker={kick("Paid")}
          title="Thank you. Your order is in."
          order={order}
          card={card}
          actions={
            <>
              <PanelLink href={`/${store.slug}/aisles`} kind="solid" iconAfter="arrow_forward">
                Continue shopping
              </PanelLink>
              <PanelLink href={`/${store.slug}/account`} kind="out">
                See your orders
              </PanelLink>
            </>
          }
        >
          {order.collect
            ? orderPlacedLine(store.collectionReadyIn)
            : `PayFast confirmed your payment.${when} If anything sells out before we pack, we follow the choice you made for that item.`}
        </PayPanel>
      </>
    );
  }
  // A demo store's GR-pending link shows the failed page without changing the order.
  const demoFailed = store.isDemo && query.view === "failed" && order.status === "pending_payment";
  if (order.status === "failed" || demoFailed) {
    return (
      <PayPanel
        icon="error"
        kicker={kick("Not paid")}
        title="Your payment didn't go through"
        order={order}
        actions={
          <>
            <form action={tryAgainAction.bind(null, store.slug, order.reference)} className={panelStyles.form}>
              <button type="submit" className={`${panelStyles.b} ${panelStyles.lg} ${panelStyles.solid}`}>
                <SMIcon name="lock" size={16} />
                Try again on PayFast
              </button>
            </form>
            <PanelLink href={bagHref} kind="out">
              Back to your bag
            </PanelLink>
          </>
        }
      >
        PayFast couldn&apos;t take the payment, so no money left your account and your order isn&apos;t placed. Your bag is saved. You can try again with another card or Instant EFT.
      </PayPanel>
    );
  }
  if (order.status === "pending_payment" && query.cancelled === "1") {
    return (
      <PayPanel
        icon="undo"
        kicker={kick("Cancelled")}
        title="You cancelled the payment"
        order={order}
        actions={
          <>
            <PanelLink href={payHref} kind="solid" icon="lock">
              Pay now
            </PanelLink>
            <PanelLink href={bagHref} kind="out">
              Back to your bag
            </PanelLink>
          </>
        }
      >
        Nothing was charged and your order isn&apos;t placed. Your bag is still here when you&apos;re ready.
      </PayPanel>
    );
  }
  if (order.status === "pending_payment") {
    return (
      <PayPanel
        icon="hourglass_top"
        kicker={kick("Waiting for PayFast")}
        title="Checking your payment"
        order={order}
        actions={
          <PanelLink href={`/${store.slug}/order/${order.reference}`} kind="solid" iconAfter="refresh">
            Check again
          </PanelLink>
        }
        after={
          store.isDemo ? (
            <span className={panelStyles.demoLine}>
              Demo:{" "}
              <a href={`/${store.slug}/order/${order.reference}?view=failed`} className={panelStyles.linkPlain}>
                see a payment that didn&apos;t go through
              </a>
            </span>
          ) : null
        }
      >
        You&apos;re back from PayFast. We&apos;re waiting for PayFast to confirm your payment, which usually takes under a minute. This page updates by itself. Please don&apos;t pay again.
        <PendingRefresh />
      </PayPanel>
    );
  }
  // An order the store cancelled: not drawn for Grocery, so the shared page.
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
      summary={<OrderSummary order={order} />}
    >
      If you still want these items, you can order them again from the store.
    </OrderPanel>
  );
}
