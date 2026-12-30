// /dashboard/<slug>/products/reviews: RV-list (waiting for you, and on your
// store) and RV-none (no reviews yet), phone and computer (second canvas).
// The owner's alone: staff get "not found", as on Aisles.
import type { Metadata } from "next";
import Link from "next/link";
import { Stars } from "@/components/storefront/reviews/Stars";
import { SMIcon } from "@/components/ui/SMIcon";
import { shortDay } from "@/lib/dashboard/order-documents";
import { average, ownerName, REVIEW_WORDS as W, storeSummary, waitingCount } from "@/lib/shop/review-words";
import { ownerReviews } from "@/lib/shop/reviews";
import { productHref } from "@/lib/shop/view";
import { aislePage, Back, Frame, Head, Panel, styles as aisles } from "../aisles/ui";
import styles from "./Reviews.module.css";

export const metadata: Metadata = { title: "Reviews · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Row = Awaited<ReturnType<typeof ownerReviews>>["waiting"][number];

function ReviewRow({ r, href }: { r: Row; href: string }) {
  return (
    <Link href={href} prefetch={false} className={styles.row}>
      <span className={styles.rowHead}>
        <Stars rating={r.rating} size={16} color="var(--frame-primary)" />
        <b className={styles.name}>{ownerName(r.firstName, r.lastInitial)}</b>
        <span className={styles.on}>{`on ${r.product.name}`}</span>
        <span className={styles.date}>{shortDay(r.createdAt)}</span>
      </span>
      {r.body ? <span className={styles.rowText}>{r.body}</span> : null}
    </Link>
  );
}

export default async function ReviewsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { store, frame } = await aislePage(slug, `/dashboard/${slug}/products/reviews`);
  const base = `/dashboard/${store.slug}/products`;
  const { waiting, approved, waitingCount: count, ratings } = await ownerReviews(store.id);

  if (count === 0 && ratings.length === 0) {
    // RV-none.
    return (
      <Frame frame={frame}>
        <Back href={base}>Products</Back>
        <Head kick={W.listKick} title={W.listTitle} />
        <Panel id="no-reviews" title={W.noneTitle}>
          <div className={styles.what}>
            <p className={styles.body}>{W.noneLead}</p>
          </div>
        </Panel>
      </Frame>
    );
  }

  return (
    <Frame frame={frame}>
      <Back href={base}>Products</Back>
      <Head
        kick={W.listKick}
        title={W.listTitle}
        lead={W.listLead}
        // Not drawn with nothing waiting: the tag is left out.
        tag={
          count > 0 ? (
            <span className={`${aisles.tag} ${styles.tagWait}`}>
              <SMIcon name="schedule" size={14} />
              {waitingCount(count)}
            </span>
          ) : undefined
        }
      />
      {/* Not drawn: with nothing waiting, or nothing on the store yet, that panel is left out. */}
      {waiting.length > 0 ? (
        <Panel id="waiting" title={W.waiting}>
          {waiting.map((r) => (
            <ReviewRow key={r.id} r={r} href={`${base}/reviews/${r.id}`} />
          ))}
        </Panel>
      ) : null}
      {approved.length > 0 ? (
        <Panel id="on-store" title={W.onStore} lead={storeSummary(average(ratings), ratings.length)}>
          {approved.map((r) => (
            <ReviewRow key={r.id} r={r} href={productHref(store.slug, r.product.slug)} />
          ))}
        </Panel>
      ) : null}
    </Frame>
  );
}
