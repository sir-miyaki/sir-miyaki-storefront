// /<store>/account/returns: GR-returns (canvas 2, 1440 and 390), the signed-in
// shopper's own return requests in this store, newest first. Grocery stores.
// Undrawn, plain stand-ins: the line when there are none yet, and the
// Approved and Declined tags (lib/shop/return-words.ts shopperTag).
// "Read the returns policy" opens GR-shipping, which isn't built (step 15),
// so it stays hidden until then.
import type { Metadata } from "next";
import Link from "next/link";
import { refundsOpen } from "@/lib/shop/refunds-open";
import { notFound } from "next/navigation";
import { AccountShell } from "@/components/storefront/account/AccountShell";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "@/components/storefront/account/Account.module.css";
import orders from "@/components/storefront/account/Orders.module.css";
import r from "@/components/storefront/account/Returns.module.css";
import { prisma } from "@/lib/db";
import { formatRand } from "@/lib/plans";
import { storeProvider } from "@/lib/store-payments";
import { isGroceryKind } from "@/lib/shop/grocery";
import { providerName } from "@/lib/shop/order-emails";
import { itemsWord, paddedDay, shopperTag, thingCount } from "@/lib/shop/return-words";
import { shopperReturns } from "@/lib/shop/returns";
import { accountPath, returnsPath } from "@/lib/shop/shopper-paths";
import { accountPage } from "../account-page";

export const metadata: Metadata = { title: "Returns", robots: { index: false } };

export default async function ReturnsPage({ params }: { params: Promise<{ store: string }> }) {
  // Shut with refunds (refundsOpen()): an approved return promises a refund.
  if (!refundsOpen()) notFound();
  const { store: slug } = await params;
  const page = await accountPage(slug, returnsPath);
  if (!page) return null;
  const { store, shopper, shell } = page;
  if (!isGroceryKind(store.kind)) notFound();
  const [rows, payments] = await Promise.all([
    shopperReturns(store.id, shopper.id),
    prisma.store.findUnique({ where: { id: store.id }, select: { paymentProvider: true } }),
  ]);
  const provider = providerName(storeProvider({ paymentProvider: payments?.paymentProvider ?? "payfast" }));
  return (
    <AccountShell {...shell} current="returns">
      <div className={styles.head}>
        <h2 className={styles.h2}>Returns and problems</h2>
        <p className={styles.lede}>
          If something arrives damaged, wrong or missing, tell the store from the order. Refunds go back to the card or account you paid with through {provider}.
        </p>
      </div>
      {rows.map((x) => {
        const tag = shopperTag(x.status);
        return (
          <div key={x.id} className={r.row}>
            <div className={orders.meta}>
              <span className={orders.pr}>Return for {x.order.reference}</span>
              <span className={orders.k}>
                Asked {paddedDay(x.createdAt)} · {itemsWord(thingCount(x.lines))}
              </span>
            </div>
            <span className={tag.tone === "live" ? orders.live : orders.soft}>{tag.word}</span>
            <span className={orders.pr}>{formatRand(x.status === "refunded" && x.refundCents !== null ? x.refundCents : x.askedCents)}</span>
          </div>
        );
      })}
      {rows.length === 0 ? <p className={orders.none}>You haven’t asked for a return yet.</p> : null}
      <p className={`${styles.body15} ${r.mt24}`}>To start a new one, open the order it’s about.</p>
      <div className={styles.btns}>
        <Link href={accountPath(store.slug)} prefetch={false} className={`${styles.b} ${styles.out}`}>
          Choose an order
          <SMIcon name="arrow_forward" style={{ fontSize: 16 }} />
        </Link>
      </div>
    </AccountShell>
  );
}
