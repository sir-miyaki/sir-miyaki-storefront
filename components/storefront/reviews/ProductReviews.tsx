// A Grocery product's "What shoppers say" (canvas 2, approved): GA-product
// with approved reviews, GR-product-noreviews with none. A server component,
// passed into the product page, so it adds nothing to the page's own script.
// Review text and the store's reply are drawn as text only.
import Link from "next/link";
import { SMIcon } from "@/components/ui/SMIcon";
import { shortDay } from "@/lib/dashboard/order-documents";
import { average, fromShoppers, ratingBars, REVIEW_WORDS as W, REVIEWS_SHOWN, showAll } from "@/lib/shop/review-words";
import { Stars } from "./Stars";
import styles from "./Reviews.module.css";

export interface ShownReview {
  id: string;
  firstName: string;
  rating: number;
  body: string;
  reply: string;
  createdAt: Date;
}

function ReviewItem({ r }: { r: ShownReview }) {
  return (
    <article className={styles.review}>
      <div className={styles.reviewHead}>
        <Stars rating={r.rating} size={14} color="var(--fg-heading)" />
        <span className={styles.nm}>{r.firstName}</span>
        <span className={styles.tag}>
          <SMIcon name="check" size={12} />
          {W.bought}
        </span>
        <span className={styles.date}>{shortDay(r.createdAt)}</span>
      </div>
      {r.body ? <p className={styles.text}>{r.body}</p> : null}
      {r.reply ? (
        <div className={styles.reply}>
          <span className={styles.k10}>{W.storeReplied}</span>
          {r.reply}
        </div>
      ) : null}
    </article>
  );
}

/** "Show all N reviews" opens the rest in place (#all-reviews, CSS only: the
 *  page keeps no script for it), then goes. */
export function ProductReviews({ reviews, ratings, ordersHref }: { reviews: ShownReview[]; ratings: number[]; ordersHref: string }) {
  const head = (
    <div className={styles.head}>
      <div>
        <span className={styles.k}>{W.pdpKick}</span>
        <h2 className={styles.h2}>{W.pdpTitle}</h2>
      </div>
    </div>
  );
  if (ratings.length === 0) {
    return (
      <section className={styles.sec} id="reviews">
        {head}
        <div className={styles.none}>
          <p className={styles.nm}>{W.pdpNone}</p>
          <p className={styles.body15}>{W.pdpNoneLead}</p>
          <Link href={ordersHref} prefetch={false} className={styles.ordersLink}>
            {W.goToOrders}
          </Link>
        </div>
      </section>
    );
  }
  const avg = average(ratings);
  const first = reviews.slice(0, REVIEWS_SHOWN);
  const rest = reviews.slice(REVIEWS_SHOWN);
  return (
    <section className={styles.sec} id="reviews">
      {head}
      <div className={styles.grid}>
        <div className={styles.summary}>
          <div className={styles.avgRow}>
            <span className={styles.avg}>{avg}</span>
            <span className={styles.outOf}>{W.outOf5}</span>
          </div>
          <Stars rating={Math.round(Number(avg))} size={18} color="var(--fg-heading)" label={false} />
          <span className={styles.outOf}>{fromShoppers(ratings.length)}</span>
          <div className={styles.bars}>
            {ratingBars(ratings).map((b) => (
              <div key={b.stars} className={styles.bar}>
                <span className={styles.barNum}>{b.stars}</span>
                <SMIcon name="star" size={12} />
                <span className={styles.track}>
                  <span className={styles.fill} style={{ width: b.width }} />
                </span>
                <span className={styles.barCount}>{b.count}</span>
              </div>
            ))}
          </div>
          <p className={styles.muted}>{W.onlyBuyers}</p>
        </div>
        <div>
          {first.map((r) => (
            <ReviewItem key={r.id} r={r} />
          ))}
          {rest.length > 0 ? (
            <>
              <div id="all-reviews" className={styles.more}>
                {rest.map((r) => (
                  <ReviewItem key={r.id} r={r} />
                ))}
              </div>
              <a className={`${styles.b} ${styles.out} ${styles.showAll}`} href="#all-reviews">
                {showAll(ratings.length)}
              </a>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}
