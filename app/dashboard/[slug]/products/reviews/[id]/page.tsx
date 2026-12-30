// /dashboard/<slug>/products/reviews/<id>: RV-one (a waiting review, with
// the reply box, Approve and show it and Hide it) and, once approved
// (?approved=1), RV-approved. Phone and computer (second canvas). Only this
// store's own reviews; a hidden one, another store's or a made-up id is the
// same "not found". The owner's alone.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Stars } from "@/components/storefront/reviews/Stars";
import { SMIcon } from "@/components/ui/SMIcon";
import { shortDay } from "@/lib/dashboard/order-documents";
import { REVIEW_WORDS as W } from "@/lib/shop/review-words";
import { ownerReview } from "@/lib/shop/reviews";
import { aislePage, Back, Frame, Head, Panel, styles as aisles } from "../../aisles/ui";
import { decideReviewAction } from "../actions";
import { DecideForm } from "../DecideForm";
import styles from "../Reviews.module.css";

export const metadata: Metadata = { title: "Review · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug, id } = await params;
  const justApproved = (await searchParams)?.approved === "1";
  const { store, frame } = await aislePage(slug, `/dashboard/${slug}/products/reviews/${id}`);
  const review = await ownerReview(store.id, id);
  if (!review) notFound();
  const list = `/dashboard/${store.slug}/products/reviews`;
  const title = W.oneTitle(review.firstName, review.lastInitial);
  const kick = W.oneKick(review.product.name);

  if (review.status === "approved") {
    // RV-approved. Opened again later (not drawn), the page has no note.
    return (
      <Frame frame={frame}>
        <Back href={list}>{W.listTitle}</Back>
        {justApproved ? (
          <div role="status" className={aisles.saved}>
            <SMIcon name="check_circle" />
            <span>{W.approved(review.product.name, review.reply !== "")}</span>
          </div>
        ) : null}
        <Head
          kick={kick}
          title={title}
          tag={
            <span className={`${aisles.tag} ${aisles.tagSolid}`}>
              <SMIcon name="check" size={14} />
              {W.onStore}
            </span>
          }
        />
        <Panel id="shoppers-see" title={W.shoppersSee}>
          <div className={styles.what}>
            <Stars rating={review.rating} size={16} color="var(--frame-primary)" className={styles.stars} />
            {review.body ? <p className={styles.body}>{review.body}</p> : null}
            {review.reply ? <p className={styles.para}>{W.yourReply(review.reply)}</p> : null}
          </div>
        </Panel>
        <div className={aisles.actions}>
          <a className={`${aisles.btn} ${aisles.btnQuiet}`} href={list}>
            {W.backToReviews}
          </a>
        </div>
      </Frame>
    );
  }

  return (
    <Frame frame={frame}>
      <Back href={list}>{W.listTitle}</Back>
      <Head
        kick={kick}
        title={title}
        tag={
          <>
            <span className={`${aisles.tag} ${styles.tagWait}`}>
              <SMIcon name="schedule" size={14} />
              {W.waiting}
            </span>
            <span className={aisles.tag}>
              <SMIcon name="check" size={14} />
              {W.bought}
            </span>
          </>
        }
      />
      <DecideForm
        action={decideReviewAction.bind(null, store.slug, review.id)}
        wroteTitle={W.wrote(review.firstName)}
        wrote={
          <div className={styles.what}>
            <Stars rating={review.rating} size={16} color="var(--frame-primary)" className={styles.stars} />
            {review.body ? <p className={styles.body}>{review.body}</p> : null}
            <p className={styles.para}>{W.boughtOn(review.orderReference, shortDay(review.createdAt))}</p>
          </div>
        }
        note={W.hideNote(review.firstName)}
      />
    </Frame>
  );
}
