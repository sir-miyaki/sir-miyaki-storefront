// /dashboard/<slug>/orders/<reference>/cancel (owner only): OR-cancel, the
// confirm step for a paid order that hasn't been sent, and OR-cancelled, the
// same order once cancelled (with the success line straight after, ?done=1).
// Second canvas, phone and computer. Any other order goes back to its page.
// The refund goes back through the store's own PayFast or Paystack first
// (lib/shop/order-cancel.ts); ORDER_CANCEL=off shuts the page (404).
// Undrawn: a refused refund (?failed=1) and an unclear answer (the order's
// own refundState "unknown", shown whatever the address says). Stand-ins in
// lib/shop/refund-words.ts, with the store's own payment company, above the
// same confirm step; nothing is cancelled. Pressing again asks the company
// first (lib/shop/refund.ts). PayFast can't be asked, so an unclear PayFast
// cancel also shows OR-refund-failed's drawn "I refunded in PayFast" (Tshepo,
// 1 Jan 2027: "Yes"), which finishes the cancel on the owner's word.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/platform/AppFrame";
import { ActionForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import { requireStoreAccess } from "@/lib/platform";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { prisma } from "@/lib/db";
import { getOrder } from "@/lib/dashboard/orders";
import { formatRand } from "@/lib/plans";
import { lineRows, providerName, shortName } from "@/lib/shop/order-emails";
import { cancelRefusedLine, cancelUnknownLine } from "@/lib/shop/refund-words";
import {
  backInStockDone,
  backInStockLine,
  CANCELLABLE_STATUS,
  canConfirmCancelRefund,
  openCancelAttempt,
  itemCount,
  ORDER_CANCEL_REASONS,
  orderCancelOpen,
  orderKicker,
  shopperFirst,
} from "@/lib/shop/order-cancel";
import { cancelOrderAction, confirmCancelRefundAction } from "./actions";
import s from "./Cancel.module.css";

export const metadata: Metadata = { title: "Cancel order · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function CancelOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; ref: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug, ref } = await params;
  const q = await searchParams;
  const done = q?.done === "1";
  const askedFailed = q?.failed === "1";
  const orderPath = `/dashboard/${slug}/orders/${encodeURIComponent(ref)}`;
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], `${orderPath}/cancel`);
  if (!orderCancelOpen()) notFound();
  const order = await getOrder(store.id, ref);
  if (!order) notFound();
  const cancelled = order.status === "cancelled" && order.refundCents !== null;
  if (order.status !== CANCELLABLE_STATUS && !cancelled) redirect(orderPath);
  // The success line only for an order that really is cancelled.
  if (done && !cancelled) redirect(orderPath);

  const base = `/dashboard/${store.slug}`;
  const ownPath = `${base}/orders/${encodeURIComponent(order.reference)}`;
  const count = itemCount(order.lines);
  const provider = providerName(order.paymentProvider);
  const first = shopperFirst(order.name);
  // The true state comes from the order itself, never only the address.
  // "unknown", or "sending" left past the safe time (a crash): the same.
  const now = new Date();
  const openTry = order.refundState === "unknown" || order.refundState === "sending" ? await openCancelAttempt(prisma, store.id, order.id, now) : null;
  const unclear = order.refundState === "unknown" || (order.refundState === "sending" && openTry !== null);
  const failed = askedFailed && !unclear && order.refundState === null;
  const frame = storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, `${base}/orders`, "Orders", {
    role,
    newAlerts: await newAlertCount(store),
  });

  if (cancelled) {
    const refund = formatRand(order.refundCents ?? 0);
    const extra = [
      ...(order.discountCode && order.discountCents > 0 ? [{ label: `Discount · ${order.discountCode}`, value: `−${formatRand(order.discountCents)}` }] : []),
      ...(order.deliveryCents > 0 ? [{ label: "Delivery", value: formatRand(order.deliveryCents) }] : []),
    ];
    return (
      <AppFrame {...frame}>
        <a className={s.back} href={`${base}/orders`}>
          <SMIcon name="arrow_back" />
          Orders
        </a>
        {done ? (
          <div className={s.status} role="status">
            <SMIcon name="check_circle" color="var(--frame-primary)" />
            <span>
              Order {order.reference} cancelled. {refund} sent back through {provider} and {first} has been emailed.
            </span>
          </div>
        ) : null}
        <div className={s.head}>
          <span className={s.kick}>{orderKicker(order.createdAt)}</span>
          <h1 className={s.title}>{order.reference}</h1>
          <div className={s.tags}>
            <span className={s.tag}>
              <SMIcon name="block" size={14} />
              Cancelled
            </span>
            <span className={`${s.tag} ${s.tagSolid}`}>
              <SMIcon name="currency_exchange" size={14} />
              Refunded {refund}
            </span>
          </div>
        </div>
        <section className={s.panel} aria-labelledby="items-h">
          <div className={s.panelHead}>
            <h2 id="items-h" className={s.h2}>
              Items
            </h2>
          </div>
          <ul className={s.items}>
            {[...lineRows(order.lines), ...extra].map((r, i) => (
              <li key={i} className={s.item}>
                <span>{r.label}</span>
                <span className={s.money}>{r.value}</span>
              </li>
            ))}
            <li className={s.itemTotal}>
              <span>Refunded</span>
              <span className={s.money}>{refund}</span>
            </li>
          </ul>
          <p className={s.note}>{backInStockDone(count)}</p>
        </section>
        <div className={s.buttons}>
          <a className={`${s.btn} ${s.quiet}`} href={`${base}/orders`}>
            Back to orders
          </a>
        </div>
      </AppFrame>
    );
  }

  const total = formatRand(order.totalCents);
  return (
    <AppFrame {...frame}>
      <a className={s.back} href={ownPath}>
        <SMIcon name="arrow_back" />
        Order {order.reference}
      </a>
      {failed || unclear ? (
        <div className={s.status} role="alert">
          <SMIcon name="error" color="#8C2F23" />
          <span>{unclear ? cancelUnknownLine(provider) : cancelRefusedLine(provider)}</span>
        </div>
      ) : null}
      <div className={s.head}>
        <span className={s.kick}>{orderKicker(order.createdAt)}</span>
        <h1 className={s.title}>Cancel order {order.reference}?</h1>
        <div className={s.tags}>
          <span className={s.tag}>
            <SMIcon name="payments" size={14} />
            Paid, not sent yet
          </span>
        </div>
      </div>
      <ActionForm action={cancelOrderAction.bind(null, store.slug, order.reference)} className={s.form}>
        <div className={s.grid}>
          <section className={s.panel} aria-labelledby="what-h">
            <div className={s.panelHead}>
              <h2 id="what-h" className={s.h2}>
                What happens
              </h2>
            </div>
            <ul className={s.steps}>
              {/* Drawn "to how he paid": "they", since a name never tells us how someone is addressed. */}
              <li>
                {shortName(order.name)} gets {total} back through {provider}, to how they paid.
              </li>
              <li>{backInStockLine(count)}</li>
              <li>We email {first} that the order is cancelled.</li>
              <li>You can’t undo this.</li>
            </ul>
          </section>
          <section className={s.panel} aria-labelledby="why-h">
            <div className={s.panelHead}>
              <h2 id="why-h" className={s.h2}>
                Why are you cancelling?
              </h2>
            </div>
            <div className={s.choices} role="radiogroup" aria-labelledby="why-h">
              {ORDER_CANCEL_REASONS.map(([code, label], i) => (
                <label key={code} className={s.choice}>
                  <input type="radio" name="reason" value={code} defaultChecked={i === 0} />
                  <span className={s.ring} aria-hidden="true" />
                  <span className={s.choiceText}>{label}</span>
                </label>
              ))}
            </div>
          </section>
        </div>
        <div className={s.buttons}>
          <button type="submit" className={`${s.btn} ${s.danger}`}>
            Cancel order and refund {total}
          </button>
          <a className={`${s.btn} ${s.quiet}`} href={ownPath}>
            Keep the order
          </a>
        </div>
      </ActionForm>
      {unclear && canConfirmCancelRefund(order, openTry, now) ? (
        <ActionForm action={confirmCancelRefundAction.bind(null, store.slug, order.reference)} className={s.buttons}>
          <button type="submit" className={`${s.btn} ${s.quiet}`}>
            I refunded in {provider}
          </button>
        </ActionForm>
      ) : null}
    </AppFrame>
  );
}
