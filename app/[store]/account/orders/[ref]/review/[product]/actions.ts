"use server";
// GR-review-write's Send review. The store comes from the address, the
// shopper from this store's session (never the form), and lib/shop/reviews.ts
// checks again that this shopper's paid order holds the product.
import { headers } from "next/headers";
import { goTo } from "@/lib/dashboard/go-to";
import { requireShopper } from "@/lib/shop/shopper-auth";
import { reviewPath, reviewSentPath } from "@/lib/shop/shopper-paths";
import { REVIEW_ERRORS } from "@/lib/shop/review-words";
import { reviewSendAllowed, submitReview } from "@/lib/shop/reviews";
import { SHOPPER_ERRORS } from "@/lib/shop/shopper-words";
import { pageStore } from "../../../../page-store";
import type { ReviewFormState } from "@/components/storefront/reviews/ReviewForm";

const text = (v: FormDataEntryValue | null, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export async function sendReviewAction(slug: string, reference: string, product: string, _prev: ReviewFormState, form: FormData): Promise<ReviewFormState | { target: string }> {
  const s = String(slug);
  const ref = String(reference);
  const p = String(product);
  const rating = text(form.get("rating"), 2);
  // A little over the limit, so "Make this shorter." can show.
  const body = text(form.get("body"), 4000);
  const kept = { rating: /^[1-5]$/.test(rating) ? Number(rating) : null, body: body.slice(0, 1000) };
  const store = await pageStore(s);
  if (!store) return { errors: { form: REVIEW_ERRORS.closed }, ...kept };
  const shopper = await requireShopper(store.slug, reviewPath(store.slug, ref, p));
  if (!reviewSendAllowed(shopper.id, await headers())) return { errors: { form: SHOPPER_ERRORS.tooMany }, ...kept };
  const res = await submitReview(store, shopper, ref, p, { rating, body });
  if (!res.ok) return { errors: res.errors, ...kept };
  return goTo(reviewSentPath(store.slug, ref, p));
}
