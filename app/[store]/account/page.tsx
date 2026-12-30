// /<store>/account: the signed-in shopper's orders in this store (GR-account
// on canvas 2; ST-account's body on the CRM redesign canvas), newest first.
// Signed out, it opens GR-signin and comes back here. Only orders placed while
// signed in to this store are theirs (StoreOrder.shopperId, set from the
// session at checkout). A paid Grocery order opens GN-order-detail; an order
// the store sent opens its tracking page; any other opens the order's page.
import type { Metadata } from "next";
import Link from "next/link";
import { AccountShell } from "@/components/storefront/account/AccountShell";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "@/components/storefront/account/Orders.module.css";
import { formatRand } from "@/lib/plans";
import { docDate } from "@/lib/plan-documents";
import { shopperOrders } from "@/lib/shop/order-history";
import { itemsWord, orderHref, orderTag } from "@/lib/shop/order-history-words";
import { accountPath } from "@/lib/shop/shopper-paths";
import { accountPage } from "./account-page";

export const metadata: Metadata = { title: "Your orders", robots: { index: false } };

export default async function AccountPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const page = await accountPage(slug, accountPath);
  if (!page) return null;
  const { store, shopper, shell } = page;
  const orders = await shopperOrders(store.id, shopper.id);
  return (
    <AccountShell {...shell} current="orders">
      {orders.length === 0 ? (
        // Not drawn: a shopper with no orders here yet. A plain line.
        <p className={styles.none}>No orders yet. What you order here while signed in will show up on this page.</p>
      ) : (
        <div>
          {orders.map((o) => {
            const tag = orderTag(o.status, store.kind, o);
            const href = orderHref(store.slug, o, store.kind);
            const sub = <span className={styles.k}>{`${docDate(o.createdAt)} · ${itemsWord(o.lines)}`}</span>;
            const view = (
              <>
                View
                <SMIcon name="arrow_forward" size={16} />
              </>
            );
            // A sent order: its reference links to tracking, as drawn.
            if (o.status === "fulfilled") {
              return (
                <div key={o.reference} className={styles.row}>
                  <div className={styles.meta}>
                    <Link href={href} prefetch={false} className={styles.refLink}>
                      {o.reference}
                    </Link>
                    {sub}
                  </div>
                  <span className={styles.live}>{tag.word}</span>
                  <span className={styles.pr}>{formatRand(o.totalCents)}</span>
                  <Link href={href} prefetch={false} className={`${styles.view} ${styles.rowView}`}>
                    {view}
                  </Link>
                </div>
              );
            }
            // Any other order: the whole row opens it (GR-account-p), with View drawn at 1440.
            return (
              <Link key={o.reference} href={href} prefetch={false} aria-label={`Order ${o.reference}`} className={styles.row}>
                <div className={styles.meta}>
                  <span className={styles.ref}>{o.reference}</span>
                  {sub}
                </div>
                <span className={tag.tone === "live" ? styles.live : styles.soft}>{tag.word}</span>
                <span className={styles.pr}>{formatRand(o.totalCents)}</span>
                <span className={`${styles.view} ${styles.rowView}`}>{view}</span>
              </Link>
            );
          })}
        </div>
      )}
    </AccountShell>
  );
}
