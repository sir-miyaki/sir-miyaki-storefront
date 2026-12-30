"use client";
// GR-review-write's form (canvas 2, 1440 and 390): the five rating stars as
// radios, the review box, the line on how it shows, Send review and Cancel.
// Its own page, so none of this is in the product page's script. Error lines
// aren't drawn on a GR screen: "Make this shorter." is approved (28 Dec);
// "Choose a rating." is a plain stand-in.
import Link from "next/link";
import { useState } from "react";
import { useServerForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import { ratingWords, REVIEW_MAX, REVIEW_WORDS as W, starLabel } from "@/lib/shop/review-words";
import styles from "./Reviews.module.css";

export interface ReviewFormState {
  errors: Partial<Record<"rating" | "body" | "form", string>>;
  rating: number | null;
  body: string;
}

type Act = (prev: ReviewFormState, form: FormData) => Promise<ReviewFormState | { target: string }>;

function ErrorLine({ id, text }: { id: string; text?: string }) {
  if (!text) return null;
  return (
    <span id={id} role="alert" className={styles.err}>
      <SMIcon name="error" size={16} />
      {text}
    </span>
  );
}

function Fields({ state, first, cancelHref, pending }: { state: ReviewFormState; first: string; cancelHref: string; pending: boolean }) {
  const [rating, setRating] = useState<number | null>(state.rating);
  const e = state.errors;
  return (
    <>
      <ErrorLine id="review-form-error" text={e.form} />
      <fieldset className={styles.fieldset} aria-describedby={e.rating ? "review-rating-error" : undefined}>
        <legend className={styles.legend}>{W.yourRating}</legend>
        <div className={styles.radios}>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className={styles.radio}>
              <input
                type="radio"
                name="rating"
                value={n}
                aria-label={starLabel(n)}
                className={styles.radioInput}
                checked={rating === n}
                onChange={() => setRating(n)}
              />
              <SMIcon name="star" size={30} color="var(--fg-heading)" fill={rating !== null && n <= rating} />
            </label>
          ))}
        </div>
        {rating !== null ? <span className={styles.outOf}>{ratingWords(rating)}</span> : null}
        <ErrorLine id="review-rating-error" text={e.rating} />
      </fieldset>
      <div className={styles.fld}>
        <label htmlFor="review-body" className={styles.label}>
          {W.yourReview}
        </label>
        <textarea
          id="review-body"
          name="body"
          defaultValue={state.body}
          maxLength={REVIEW_MAX.body}
          aria-invalid={e.body ? true : undefined}
          aria-describedby={e.body ? "review-body-error" : undefined}
          className={e.body ? `${styles.area} ${styles.wrong}` : styles.area}
        />
        <ErrorLine id="review-body-error" text={e.body} />
      </div>
      <div className={styles.muted}>{W.showsAs(first)}</div>
      <div className={styles.btns}>
        <button type="submit" className={`${styles.b} ${styles.solid}`} disabled={pending}>
          {W.send}
        </button>
        <Link href={cancelHref} prefetch={false} className={`${styles.b} ${styles.ghost}`}>
          {W.cancel}
        </Link>
      </div>
    </>
  );
}

export function ReviewForm({ action, first, cancelHref }: { action: Act; first: string; cancelHref: string }) {
  const { state, pending, formProps } = useServerForm(action, { errors: {}, rating: null, body: "" });
  return (
    <form {...formProps} className={styles.form} noValidate>
      {/* Keyed by the answer, so a returned error redraws with what was typed. */}
      <Fields key={`${state.rating ?? 0}:${state.body.length}:${Object.keys(state.errors).join()}`} state={state} first={first} cancelHref={cancelHref} pending={pending} />
    </form>
  );
}
