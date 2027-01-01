// Product reviews (step 13), server only. The rules, from the brief and the
// drawings:
//  - Only a shopper who bought the product can review it: a paid order of
//    theirs (StoreOrder.shopperId, set from that store's session at checkout)
//    in the same store, holding the product. The order, the product and the
//    shopper are always looked up again here, never taken from the form.
//  - One review per shopper and product (a unique key; a second send finds it).
//  - It shows on the product page only once the store's owner approves it.
//    Approve and Hide each move a waiting review one step, once: a
//    conditional update, so two presses can't both land.
//  - EM-owner-review is queued for each owner in the same transaction as the
//    review, once per review and owner (its dedupeKey).
//  - Review text and replies are kept as plain text and always drawn as text
//    (React and escapeHtml escape them); nothing turns them into HTML or links.
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { renderEmail, type RenderedEmail } from "@/lib/email/frame";
import { firstName as firstWord, storeOwners } from "@/lib/email/owner-emails";
import { publicUrl } from "@/lib/secret";
import { clientIp, hit, rateLimitEnabled } from "@/lib/rate-limit";
import { isGroceryKind } from "./grocery";
import { isReference } from "./reference";
import { cleanText, readRating, REVIEW_ERRORS, REVIEW_MAX, REVIEWS_READ, starsWords } from "./review-words";

export const OWNER_REVIEW_KIND = "owner_review";

/** Review sends: per shopper and per address, so one person can't flood a store. */
export const REVIEW_LIMITS = {
  perShopper: { limit: 10, windowMs: 10 * 60_000 },
  perIp: { limit: 30, windowMs: 10 * 60_000 },
  /** Approve and Hide, per owner and store. */
  decide: { limit: 60, windowMs: 10 * 60_000 },
} as const;

export function reviewSendAllowed(shopperId: string, headers: Headers, now = Date.now()): boolean {
  if (!rateLimitEnabled()) return true;
  if (!hit(`review:${shopperId}`, REVIEW_LIMITS.perShopper, now).ok) return false;
  return hit(`review-ip:${clientIp(headers)}`, REVIEW_LIMITS.perIp, now).ok;
}

export function reviewDecideAllowed(userId: string, storeId: string, now = Date.now()): boolean {
  if (!rateLimitEnabled()) return true;
  return hit(`review-decide:${userId}:${storeId}`, REVIEW_LIMITS.decide, now).ok;
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,99}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
export const isReviewId = (v: string) => ID_RE.test(v);

/** The paid order of this shopper's, in this store, that holds this product;
 *  null when there is none (an unpaid, another shopper's or another store's
 *  order, or a product it doesn't hold). */
export async function reviewablePurchase(storeId: string, shopperId: string, reference: string, productSlug: string) {
  if (!isReference(reference) || !SLUG_RE.test(productSlug)) return null;
  const product = await prisma.storeProduct.findFirst({
    where: { storeId, slug: productSlug, active: true },
    select: { id: true, slug: true, name: true, categoryId: true },
  });
  if (!product) return null;
  const order = await prisma.storeOrder.findFirst({
    where: {
      storeId,
      shopperId,
      reference,
      status: { in: ["paid", "fulfilled"] },
      paidAt: { not: null },
      lines: { some: { productId: product.id } },
    },
    select: { id: true, reference: true, paidAt: true, deliveredAt: true },
  });
  if (!order || !order.paidAt) return null;
  return { product, order: { ...order, paidAt: order.paidAt } };
}

/** The shopper's own review of a product, whatever its state. */
export function ownReview(shopperId: string, productId: string) {
  return prisma.storeReview.findUnique({
    where: { shopperId_productId: { shopperId, productId } },
    select: { id: true, rating: true, body: true, status: true },
  });
}

export interface ReviewEmailFacts {
  storeName: string;
  slug: string;
  reviewId: string;
  shopperFirst: string;
  product: string;
  rating: number;
  body: string;
}

/** EM-owner-review (design file 3, approved 28 Dec), from Kgosi to one owner. */
export function ownerReviewEmail(r: ReviewEmailFacts, site: string): RenderedEmail {
  return renderEmail({
    subject: `New review to check: ${r.product}`,
    brand: { kind: "kgosi" },
    kicker: `${r.storeName} · Reviews`,
    heading: `${r.shopperFirst} left a review.`,
    parts: [
      { type: "detail", label: r.product, value: starsWords(r.rating) },
      // A review with no words (not drawn) has no quote.
      ...(r.body ? [{ type: "quote" as const, text: r.body }] : []),
      { type: "paragraph", text: "It shows on the product page once you approve it." },
      { type: "button", label: "Check the review", href: `${site.replace(/\/+$/, "")}/dashboard/${r.slug}/products/reviews/${r.reviewId}` },
    ],
    footer: "You keep 100% of your sales. You get this email because you have a store on Kgosi.",
    siteUrl: site,
  });
}

export type ReviewErrors = Partial<Record<"rating" | "body" | "form", string>>;
export type SubmitResult = { ok: true; created: boolean } | { ok: false; errors: ReviewErrors };

/** GR-review-write's Send review. */
export async function submitReview(
  store: { id: string; slug: string; name: string; kind: string | null },
  shopper: { id: string; firstName: string; lastName: string },
  reference: string,
  productSlug: string,
  input: { rating: unknown; body: unknown },
): Promise<SubmitResult> {
  const rating = readRating(input.rating);
  const body = cleanText(input.body);
  const errors: ReviewErrors = {};
  if (rating === null) errors.rating = REVIEW_ERRORS.noRating;
  if (body.length > REVIEW_MAX.body) errors.body = REVIEW_ERRORS.tooLong;
  if (rating === null || errors.body) return { ok: false, errors };
  // Only Grocery draws reviews: any other store gets the same closed answer.
  if (!isGroceryKind(store.kind)) return { ok: false, errors: { form: REVIEW_ERRORS.closed } };
  const bought = await reviewablePurchase(store.id, shopper.id, reference, productSlug);
  if (!bought) return { ok: false, errors: { form: REVIEW_ERRORS.closed } };
  if (await ownReview(shopper.id, bought.product.id)) return { ok: true, created: false };
  const first = firstWord(shopper.firstName, "").slice(0, 40) || "A shopper";
  const lastInitial = (shopper.lastName.trim()[0] ?? "").toUpperCase();
  const owners = await storeOwners(store.id);
  const site = publicUrl();
  try {
    await prisma.$transaction(async (tx) => {
      const review = await tx.storeReview.create({
        data: {
          storeId: store.id,
          productId: bought.product.id,
          shopperId: shopper.id,
          orderReference: bought.order.reference,
          firstName: first,
          lastInitial,
          rating,
          body,
        },
        select: { id: true },
      });
      const data = owners.map((o) => {
        const email = ownerReviewEmail(
          { storeName: store.name, slug: store.slug, reviewId: review.id, shopperFirst: first, product: bought.product.name, rating, body },
          site,
        );
        return {
          to: o.email,
          storeId: store.id,
          kind: OWNER_REVIEW_KIND,
          subject: email.subject,
          body: email.text,
          html: email.html,
          dedupeKey: `${OWNER_REVIEW_KIND}:${review.id}:${o.email.toLowerCase()}`,
        };
      });
      if (data.length > 0) await tx.emailOutbox.createMany({ data, skipDuplicates: true });
    });
  } catch (e) {
    // Two sends at once: the unique key let one in; the other finds it.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { ok: true, created: false };
    throw e;
  }
  return { ok: true, created: true };
}

const LIST_SELECT = {
  id: true,
  firstName: true,
  lastInitial: true,
  rating: true,
  body: true,
  reply: true,
  createdAt: true,
  product: { select: { name: true, slug: true } },
} as const;

/** RV-list: waiting reviews, approved ones and the store's average. */
export async function ownerReviews(storeId: string) {
  const [waiting, approved, ratings] = await Promise.all([
    prisma.storeReview.findMany({ where: { storeId, status: "waiting" }, orderBy: { createdAt: "desc" }, take: REVIEWS_READ, select: LIST_SELECT }),
    prisma.storeReview.findMany({ where: { storeId, status: "approved" }, orderBy: { createdAt: "desc" }, take: REVIEWS_READ, select: LIST_SELECT }),
    prisma.storeReview.findMany({ where: { storeId, status: "approved" }, select: { rating: true } }),
  ]);
  const waitingCount = await prisma.storeReview.count({ where: { storeId, status: "waiting" } });
  return { waiting, approved, waitingCount, ratings: ratings.map((r) => r.rating) };
}

/** RV-one, RV-approved: one review of this store's. Hidden ones are gone. */
export function ownerReview(storeId: string, id: string) {
  if (!isReviewId(id)) return Promise.resolve(null);
  return prisma.storeReview.findFirst({
    where: { id, storeId, status: { in: ["waiting", "approved"] } },
    select: { ...LIST_SELECT, status: true, orderReference: true },
  });
}

/** Approve (with an optional reply) or hide a waiting review, once. True when
 *  this press moved it. */
export async function decideReview(storeId: string, id: string, decision: "approve" | "hide", replyInput: unknown): Promise<{ ok: true; moved: boolean } | { ok: false; error: string }> {
  if (!isReviewId(id)) return { ok: true, moved: false };
  const reply = decision === "approve" ? cleanText(replyInput) : "";
  if (reply.length > REVIEW_MAX.reply) return { ok: false, error: REVIEW_ERRORS.tooLong };
  const res = await prisma.storeReview.updateMany({
    where: { id, storeId, status: "waiting" },
    data: { status: decision === "approve" ? "approved" : "hidden", reply, decidedAt: new Date() },
  });
  return { ok: true, moved: res.count === 1 };
}

/** GA-product's reviews: the approved ones, newest first, and every approved rating. */
export async function productReviews(storeId: string, productId: string) {
  const [shown, ratings] = await Promise.all([
    prisma.storeReview.findMany({
      where: { storeId, productId, status: "approved" },
      orderBy: { createdAt: "desc" },
      take: REVIEWS_READ,
      select: { id: true, firstName: true, rating: true, body: true, reply: true, createdAt: true },
    }),
    prisma.storeReview.findMany({ where: { storeId, productId, status: "approved" }, select: { rating: true } }),
  ]);
  return { shown, ratings: ratings.map((r) => r.rating) };
}
