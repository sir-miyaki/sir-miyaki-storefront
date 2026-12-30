// /<store>/account/orders/<ref>/review/<product>: GR-review-write (canvas 2,
// 1440 and 390). Only the signed-in shopper whose paid order this is, and only
// for a product the order holds; anything else is the same 404, so a
// reference can't be tried. A product they already reviewed opens
// GR-review-sent. Signed out opens GR-signin and comes back here.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AccountShell } from "@/components/storefront/account/AccountShell";
import { ReviewForm } from "@/components/storefront/reviews/ReviewForm";
import styles from "@/components/storefront/reviews/Reviews.module.css";
import { shortDay } from "@/lib/dashboard/order-documents";
import { isGroceryKind } from "@/lib/shop/grocery";
import { orderDetailPath } from "@/lib/shop/order-history-words";
import { REVIEW_WORDS as W } from "@/lib/shop/review-words";
import { ownReview, reviewablePurchase } from "@/lib/shop/reviews";
import { reviewPath, reviewSentPath } from "@/lib/shop/shopper-paths";
import { decodeParam } from "@/lib/shop/store";
import { accountPage } from "../../../../account-page";
import { sendReviewAction } from "./actions";

export const metadata: Metadata = { title: "Review what you bought", robots: { index: false } };

export default async function ReviewWritePage({ params }: { params: Promise<{ store: string; ref: string; product: string }> }) {
  const { store: slug, ref: rawRef, product: rawProduct } = await params;
  const reference = decodeParam(rawRef) ?? "";
  const productSlug = decodeParam(rawProduct) ?? "";
  const page = await accountPage(slug, (s) => reviewPath(s, reference, productSlug));
  if (!page) return null;
  const { store, shopper, shell } = page;
  if (!isGroceryKind(store.kind)) notFound();
  const bought = await reviewablePurchase(store.id, shopper.id, reference, productSlug);
  if (!bought) notFound();
  if (await ownReview(shopper.id, bought.product.id)) redirect(reviewSentPath(store.slug, reference, productSlug));
  const delivered = bought.order.deliveredAt ? shortDay(bought.order.deliveredAt) : null;
  return (
    <AccountShell {...shell} current="orders" mast={{ kick: `Order ${bought.order.reference}`, title: W.writeTitle }}>
      <div className={styles.itemHead}>
        <h2 className={styles.itemTitle}>{bought.product.name}</h2>
        <p className={styles.itemLine}>{W.fromOrder(bought.order.reference, delivered, shortDay(bought.order.paidAt))}</p>
      </div>
      <div className={styles.w640}>
        <ReviewForm
          action={sendReviewAction.bind(null, store.slug, bought.order.reference, bought.product.slug)}
          first={shopper.firstName}
          cancelHref={orderDetailPath(store.slug, bought.order.reference)}
        />
      </div>
    </AccountShell>
  );
}
