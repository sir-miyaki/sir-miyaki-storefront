// /<store>/account/orders/<ref>/review/<product>/sent: GR-review-sent (canvas
// 2, 1440 and 390): the shopper's own review, as they sent it. Only theirs:
// the same checks as GR-review-write, and a product they haven't reviewed
// opens the form instead.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AccountShell } from "@/components/storefront/account/AccountShell";
import { Stars } from "@/components/storefront/reviews/Stars";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "@/components/storefront/reviews/Reviews.module.css";
import { aisleHref, aislesHref, isGroceryKind } from "@/lib/shop/grocery";
import { orderDetailPath } from "@/lib/shop/order-history-words";
import { REVIEW_WORDS as W } from "@/lib/shop/review-words";
import { ownReview, reviewablePurchase } from "@/lib/shop/reviews";
import { reviewPath, reviewSentPath } from "@/lib/shop/shopper-paths";
import { decodeParam } from "@/lib/shop/store";
import { accountPage } from "../../../../../account-page";

export const metadata: Metadata = { title: "Review sent", robots: { index: false } };

export default async function ReviewSentPage({ params }: { params: Promise<{ store: string; ref: string; product: string }> }) {
  const { store: slug, ref: rawRef, product: rawProduct } = await params;
  const reference = decodeParam(rawRef) ?? "";
  const productSlug = decodeParam(rawProduct) ?? "";
  const page = await accountPage(slug, (s) => reviewSentPath(s, reference, productSlug));
  if (!page) return null;
  const { store, shopper, shell } = page;
  if (!isGroceryKind(store.kind)) notFound();
  const bought = await reviewablePurchase(store.id, shopper.id, reference, productSlug);
  if (!bought) notFound();
  const review = await ownReview(shopper.id, bought.product.id);
  if (!review) redirect(reviewPath(store.slug, reference, productSlug));
  // "Continue shopping" opens the product's own aisle (GA-aisle), else every aisle.
  const shopHref = bought.product.categoryId ? aisleHref(store.slug, bought.product.categoryId) : aislesHref(store.slug);
  return (
    <AccountShell {...shell} current="orders" mast={{ kick: `Order ${bought.order.reference}`, title: W.sentTitle }}>
      <div className={styles.sent}>
        <div role="status" className={styles.done}>
          <SMIcon name="check_circle" size={18} />
          <span>{W.thanks(shopper.firstName, store.name)}</span>
        </div>
        <div className={styles.card}>
          <span className={styles.k10}>{bought.product.name}</span>
          <Stars rating={review.rating} size={16} color="var(--fg-heading)" />
          {review.body ? <p className={styles.body15}>{review.body}</p> : null}
          <span className={styles.outOf}>{review.status === "approved" ? W.onPage : W.waitingCheck}</span>
        </div>
        <div className={styles.cardBtns}>
          <Link href={orderDetailPath(store.slug, bought.order.reference)} prefetch={false} className={`${styles.b} ${styles.solid}`}>
            {W.backToOrder}
          </Link>
          <Link href={shopHref} prefetch={false} className={`${styles.b} ${styles.out}`}>
            {W.continueShopping}
          </Link>
        </div>
      </div>
    </AccountShell>
  );
}
