// /<store>/account/returns/sent?order=<ref>: GR-return-sent (canvas 2, 1440
// and 390), the shopper's request for one of their own orders in this store.
// Anyone else's is a 404.
import type { Metadata } from "next";
import Link from "next/link";
import { refundsOpen } from "@/lib/shop/refunds-open";
import { notFound } from "next/navigation";
import { AccountShell } from "@/components/storefront/account/AccountShell";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "@/components/storefront/account/Account.module.css";
import orders from "@/components/storefront/account/Orders.module.css";
import r from "@/components/storefront/account/Returns.module.css";
import { isGroceryKind } from "@/lib/shop/grocery";
import { orderDetailPath } from "@/lib/shop/order-history-words";
import { lineName, reasonLabel, shopperTag } from "@/lib/shop/return-words";
import { shopperReturnFor } from "@/lib/shop/returns";
import { returnSentPath, returnsPath } from "@/lib/shop/shopper-paths";
import { accountPage } from "../../account-page";

export const metadata: Metadata = { title: "Request sent", robots: { index: false } };

export default async function ReturnSentPage({ params, searchParams }: { params: Promise<{ store: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Shut with refunds (refundsOpen()): an approved return promises a refund.
  if (!refundsOpen()) notFound();
  const { store: slug } = await params;
  const raw = (await searchParams).order;
  const reference = typeof raw === "string" ? raw.slice(0, 40) : "";
  const page = await accountPage(slug, (s) => returnSentPath(s, reference));
  if (!page) return null;
  const { store, shopper, shell } = page;
  if (!isGroceryKind(store.kind)) notFound();
  const ask = await shopperReturnFor(store.id, shopper.id, reference);
  if (!ask) notFound();
  const tag = shopperTag(ask.status);
  return (
    <AccountShell {...shell} current="returns" mast={{ kick: `Order ${ask.order.reference}`, title: "Request sent" }}>
      <div role="status" className={styles.saved}>
        <SMIcon name="check_circle" />
        <span>Sent to {store.name}. They usually reply within 2 working days.</span>
      </div>
      <div className={styles.panel}>
        <div className={styles.panelIn}>
          <span className={styles.nm}>Return for {ask.order.reference}</span>
          <span className={r.sentLine}>
            {ask.lines.map(lineName).join(", ")} · {reasonLabel(ask.reason)}
          </span>
          <span className={`${tag.tone === "live" ? orders.live : orders.soft} ${r.tagStart}`}>{tag.word}</span>
        </div>
      </div>
      <p className={`${styles.body15} ${r.mt20}`}>We emailed you a copy at {shopper.email}. You’ll see the store’s answer here and in your email.</p>
      <div className={styles.btns}>
        <Link href={returnsPath(store.slug)} prefetch={false} className={`${styles.b} ${styles.out}`}>
          See your returns
        </Link>
        <Link href={orderDetailPath(store.slug, ask.order.reference)} prefetch={false} className={`${styles.b} ${styles.ghost}`}>
          Back to the order
        </Link>
      </div>
    </AccountShell>
  );
}
