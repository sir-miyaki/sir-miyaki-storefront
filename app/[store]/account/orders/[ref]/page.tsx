// /<store>/account/orders/<ref>: GN-order-detail (canvas 2, 1440 and 390), a
// signed-in shopper's paid order in a Grocery store. Only the shopper who
// placed it while signed in (StoreOrder.shopperId, set from the session) sees
// it; anyone else's, another store's or an unpaid order is the same 404, so a
// reference can't be tried. Signed out opens GR-signin and comes back here.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountShell } from "@/components/storefront/account/AccountShell";
import { AddAllAgain } from "@/components/storefront/account/AddAllAgain";
import { SMIcon } from "@/components/ui/SMIcon";
import accountStyles from "@/components/storefront/account/Account.module.css";
import styles from "@/components/storefront/account/Orders.module.css";
import { formatRand } from "@/lib/plans";
import { docDate } from "@/lib/plan-documents";
import { dayTime, orderDocFiles, providerName, shortDay } from "@/lib/dashboard/order-documents";
import { ACCOUNT_SHOWN } from "@/lib/shop/account-shown";
import { isGroceryKind } from "@/lib/shop/grocery";
import { orderBagItems, shopperPaidOrder } from "@/lib/shop/order-history";
import { deliveryWord, itemsWord, orderDetailPath, slotDay, slotWhen, trackPath } from "@/lib/shop/order-history-words";
import { accountPath } from "@/lib/shop/shopper-paths";
import { shopDocPath } from "@/lib/shop/receipts";
import { decodeParam } from "@/lib/shop/store";
import { accountPage } from "../../account-page";

export const metadata: Metadata = { title: "Your order", robots: { index: false } };

function Step({ done, title, when }: { done: boolean; title: string; when: string | null }) {
  return (
    <li className={styles.step}>
      <span className={done ? styles.dotDone : styles.dotWait}>
        <SMIcon name={done ? "check" : "schedule"} size={14} />
      </span>
      <span className={styles.stepText}>
        <span className={styles.nm}>{title}</span>
        {when ? <span className={styles.when}>{when}</span> : null}
      </span>
    </li>
  );
}

export default async function OrderDetailPage({ params }: { params: Promise<{ store: string; ref: string }> }) {
  const { store: slug, ref: rawRef } = await params;
  const reference = decodeParam(rawRef) ?? "";
  const page = await accountPage(slug, (s) => orderDetailPath(s, reference));
  if (!page) return null;
  const { store, shopper, shell } = page;
  if (!isGroceryKind(store.kind)) notFound();
  const order = await shopperPaidOrder(store.id, shopper.id, reference);
  if (!order || !order.paidAt) notFound();
  const bag = await orderBagItems(store.id, order.lines);
  const sent = order.sentAt !== null;
  const files = orderDocFiles(order.reference);
  const hasSlot = order.slotDate !== null && order.slotStartMinute !== null && order.slotEndMinute !== null;
  return (
    <AccountShell
      {...shell}
      current="orders"
      mast={{ kick: `Order ${order.reference}`, title: `Order ${order.reference}`, line: `Placed ${docDate(order.createdAt)} · ${itemsWord(order.lines.length)} · ${formatRand(order.totalCents)}` }}
    >
      <Link href={accountPath(store.slug)} prefetch={false} className={styles.backLink}>
        <SMIcon name="arrow_back" size={16} />
        All orders
      </Link>
      <div className={styles.detail}>
        <div className={styles.main}>
          <ol aria-label="Order progress" className={styles.steps}>
            <Step done title="Paid" when={dayTime(order.paidAt)} />
            {/* Packed shows no time: no owner drawing records packing, so a
                done Packed step is a listed stand-in. Sent and Delivered read
                the times the owner's Mark as sent and Mark as delivered keep. */}
            <Step done={sent} title="Packed" when={null} />
            <Step done={sent} title="Sent" when={order.sentAt ? dayTime(order.sentAt) : null} />
            <Step
              done={order.deliveredAt !== null}
              title="Delivered"
              when={order.deliveredAt ? dayTime(order.deliveredAt) : order.slotDate ? `Expected ${slotDay(order.slotDate)}` : null}
            />
          </ol>
          {order.lines.map((l, i) => (
            <div key={i} className={styles.line}>
              <span aria-hidden="true" className={styles.thumb} />
              <span className={styles.lineText}>
                <span className={styles.nm}>{l.size ? `${l.name}, ${l.size}` : l.name}</span>
                <span className={styles.k}>{`Qty ${l.qty}`}</span>
              </span>
              <span className={styles.pr}>{formatRand(l.unitCents * l.qty)}</span>
            </div>
          ))}
          <div className={styles.sums}>
            <div className={styles.sum}>
              <span>Items</span>
              <span className={styles.pr}>{formatRand(order.subtotalCents)}</span>
            </div>
            {order.discountCode && order.discountCents > 0 ? (
              // Not drawn: an order with a discount code (worded as the receipt email words it).
              <div className={styles.sum}>
                <span>{`Discount · ${order.discountCode}`}</span>
                <span className={styles.pr}>{`−${formatRand(order.discountCents)}`}</span>
              </div>
            ) : null}
            <div className={styles.sum}>
              <span>Delivery</span>
              <span className={styles.pr}>{deliveryWord(order.deliveryCents)}</span>
            </div>
            <div className={styles.sumTotal}>
              <span className={styles.nm}>Total paid</span>
              <span className={styles.pr}>{formatRand(order.totalCents)}</span>
            </div>
          </div>
        </div>
        <div className={styles.side}>
          {hasSlot ? (
            <div className={styles.card}>
              <div className={styles.cardIn}>
                <span className={styles.k}>Delivery time</span>
                <span className={styles.cardText}>{slotWhen(order.slotDate as string, order.slotStartMinute as number, order.slotEndMinute as number)}</span>
              </div>
            </div>
          ) : null}
          {!order.collect && order.address.trim() ? (
            <div className={styles.card}>
              <div className={styles.cardIn}>
                <span className={styles.k}>Delivery address</span>
                <span className={styles.cardAddr}>
                  {[order.name.trim(), ...order.address.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)].map((part, i) => (
                    <span key={i}>
                      {i > 0 ? <br /> : null}
                      {part}
                    </span>
                  ))}
                </span>
              </div>
            </div>
          ) : null}
          <div className={styles.card}>
            <div className={styles.cardIn}>
              <span className={styles.k}>Payment</span>
              <span className={styles.cardText}>{`Paid with ${providerName(order.paymentProvider)} on ${shortDay(order.paidAt)}`}</span>
              <a href={shopDocPath(store.slug, order.reference, files.receipt)} className={styles.cardLink}>
                View receipt
              </a>
            </div>
          </div>
        </div>
      </div>
      <div className={styles.actions}>
        <Link href={trackPath(store.slug, order.reference)} prefetch={false} className={`${accountStyles.b} ${accountStyles.solid}`}>
          Track this order
          <SMIcon name="local_shipping" size={16} />
        </Link>
        {ACCOUNT_SHOWN.orderReturn ? (
          <Link href={`/${store.slug}/account/returns/new?order=${order.reference}`} prefetch={false} className={`${accountStyles.b} ${accountStyles.out}`}>
            Return or report a problem
          </Link>
        ) : null}
        {bag.length > 0 ? <AddAllAgain slug={store.slug} items={bag} className={`${accountStyles.b} ${accountStyles.out}`} /> : null}
        {ACCOUNT_SHOWN.orderHelp ? (
          <Link href={`/${store.slug}/contact`} prefetch={false} className={`${accountStyles.b} ${accountStyles.ghost}`}>
            Get help
          </Link>
        ) : null}
      </div>
    </AccountShell>
  );
}
