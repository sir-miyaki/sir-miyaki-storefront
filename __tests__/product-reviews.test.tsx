// Step 13, helper J: product reviews. Only a shopper with a paid order of
// theirs in the store holding the product can review it (GR-review-write,
// GR-review-sent); EM-owner-review is queued once per owner in the same
// transaction; the owner approves (RV-one, RV-approved) or hides it, once;
// only approved reviews show on the product page (GA-product's reviews,
// GR-product-noreviews); review text is always drawn as text. Runs against
// the helper's own test database; every row carries a random suffix and is
// removed in afterAll.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { randomBytes } from "node:crypto";

const browser = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  session: null as null | { user: { id: string; email: string; name: string; role: string } },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (browser.jar.has(name) ? { name, value: browser.jar.get(name)! } : undefined),
    set: () => undefined,
  }),
  // A fetched action: goTo answers { target } instead of redirecting.
  headers: async () => new Headers({ "x-real-ip": "10.0.0.9", "next-action": "1" }),
}));
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => browser.session) } } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
}));

import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { SHOPPER_COOKIE, startShopperSession } from "@/lib/shop/shopper-auth";
import { newReference } from "@/lib/shop/reference";
import {
  decideReview,
  OWNER_REVIEW_KIND,
  ownerReview,
  ownerReviewEmail,
  ownerReviews,
  productReviews,
  reviewablePurchase,
  reviewDecideAllowed,
  reviewSendAllowed,
  REVIEW_LIMITS,
  submitReview,
} from "@/lib/shop/reviews";
import {
  average,
  cleanText,
  fromShoppers,
  ownerName,
  ratingBars,
  ratingWords,
  readRating,
  REVIEW_ERRORS,
  REVIEW_WORDS as W,
  showAll,
  starLabel,
  storeSummary,
  waitingCount,
} from "@/lib/shop/review-words";
import { reviewPath, reviewSentPath } from "@/lib/shop/shopper-paths";
import { ProductReviews } from "@/components/storefront/reviews/ProductReviews";
import { ReviewForm } from "@/components/storefront/reviews/ReviewForm";
import { renderEmail } from "@/lib/email/frame";
import WritePage from "@/app/[store]/account/orders/[ref]/review/[product]/page";
import SentPage from "@/app/[store]/account/orders/[ref]/review/[product]/sent/page";
import { sendReviewAction } from "@/app/[store]/account/orders/[ref]/review/[product]/actions";
import ReviewsPage from "@/app/dashboard/[slug]/products/reviews/page";
import ReviewPage from "@/app/dashboard/[slug]/products/reviews/[id]/page";
import { decideReviewAction } from "@/app/dashboard/[slug]/products/reviews/actions";
import { DecideForm } from "@/app/dashboard/[slug]/products/reviews/DecideForm";

const SUFFIX = randomBytes(4).toString("hex");
const storeIds: string[] = [];
const userIds: string[] = [];
type Store = { id: string; slug: string; name: string; kind: string };

async function makeUser(tag: string) {
  const id = `rv-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" };
}

async function makeStore(tag: string, owner: string, staff?: string, kind = "Grocery"): Promise<Store> {
  const s = await prisma.store.create({
    data: {
      slug: `rv-${tag}-${SUFFIX}`,
      name: `Kgosi demo: Rv ${tag}`,
      status: "open",
      kind,
      contactEmail: "shop@example.test",
      members: { create: [{ userId: owner, role: "owner" }, ...(staff ? [{ userId: staff, role: "staff" }] : [])] },
      subscription: { create: { plan: "middle", status: "active", amountCents: 103500, trialEndsAt: null } },
    },
  });
  storeIds.push(s.id);
  return { id: s.id, slug: s.slug, name: s.name, kind: s.kind ?? "" };
}

async function makeProduct(store: Store, slug: string, name: string) {
  return prisma.storeProduct.create({ data: { storeId: store.id, slug, name, priceCents: 4500, stock: 5 } });
}

async function makeShopper(store: Store, tag: string, first = "Thandi", last = "Mokoena") {
  return prisma.shopper.create({
    data: { storeId: store.id, email: `${tag}-${SUFFIX}@example.test`, firstName: first, lastName: last, passwordHash: "x", confirmedAt: new Date() },
  });
}

async function signInShopper(s: { id: string; storeId: string }) {
  browser.jar.set(SHOPPER_COOKIE, await startShopperSession(s));
}

async function makeOrder(store: Store, shopperId: string | null, productId: string, data: Record<string, unknown> = {}) {
  return prisma.storeOrder.create({
    data: {
      reference: newReference(),
      storeId: store.id,
      shopperId,
      email: "buyer@example.test",
      name: "Thandi Mokoena",
      address: "12 Jacaranda Street",
      subtotalCents: 4500,
      deliveryCents: 0,
      totalCents: 4500,
      status: "paid",
      paidAt: new Date("2026-12-18T08:00:00Z"),
      ...data,
      lines: { create: [{ name: "Sourdough loaf", unitCents: 4500, qty: 1, productId }] },
    },
  });
}

async function threw(p: Promise<unknown> | (() => unknown)): Promise<string> {
  try {
    await (typeof p === "function" ? p() : p);
  } catch (e) {
    return (e as Error).message;
  }
  return "no error";
}

const html = async (el: Promise<ReactElement | null> | ReactElement | null) => renderToStaticMarkup((await el) as ReactElement);

let owner: Awaited<ReturnType<typeof makeUser>>;
let staff: Awaited<ReturnType<typeof makeUser>>;
let grocery: Store;
let other: Store;
let loaf: { id: string; slug: string; name: string };
let milk: { id: string; slug: string; name: string };

beforeAll(async () => {
  owner = await makeUser("owner");
  staff = await makeUser("staff");
  grocery = await makeStore("gr", owner.id, staff.id);
  other = await makeStore("ot", owner.id);
  loaf = await makeProduct(grocery, "sourdough-loaf", "Sourdough loaf");
  milk = await makeProduct(grocery, "milk", "Full cream milk");
});

beforeEach(() => {
  resetRateLimits();
  browser.jar.clear();
  browser.session = null;
});

afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

describe("review words", () => {
  it("reads ratings, cleans text and counts as drawn", () => {
    expect(readRating("5")).toBe(5);
    expect(readRating("0")).toBeNull();
    expect(readRating("6")).toBeNull();
    expect(readRating(5)).toBeNull();
    expect(cleanText(" a\r\nb\u0000c ")).toBe("a\nbc");
    expect(cleanText(null)).toBe("");
    expect(ownerName("Lerato", "M")).toBe("Lerato M.");
    expect(ownerName("Lerato", "")).toBe("Lerato");
    expect(average([])).toBe("0");
    expect(average([5, 4])).toBe("4.5");
    expect(average([5, 5])).toBe("5");
    expect(storeSummary("4.5", 18)).toBe("4.5 out of 5 from 18 reviews across your products.");
    expect(storeSummary("5", 1)).toBe("5 out of 5 from 1 review across your products.");
    expect(waitingCount(2)).toBe("2 waiting for you");
    expect(fromShoppers(12)).toBe("From 12 shoppers who bought this");
    expect(fromShoppers(1)).toBe("From 1 shopper who bought this");
    expect(showAll(12)).toBe("Show all 12 reviews");
    expect(ratingWords(5)).toBe("5 out of 5");
    expect(starLabel(1)).toBe("1 star");
    expect(starLabel(3)).toBe("3 stars");
    expect(ratingBars([])[0]).toEqual({ stars: 5, count: 0, width: "0%" });
    expect(ratingBars([5, 5, 4, 1]).map((b) => b.width)).toEqual(["50%", "25%", "0%", "0%", "25%"]);
    expect(W.oneTitle("Thabo", "P")).toBe("Thabo P.’s review");
    expect(W.approved("Linen shirt", true)).toBe("Review approved. It’s now on the Linen shirt page with your reply.");
    expect(W.approved("Linen shirt", false)).toBe("Review approved. It’s now on the Linen shirt page.");
    expect(W.fromOrder("KG-10482", "18 Dec", "17 Dec")).toBe("From order KG-10482 · delivered 18 Dec");
    expect(W.fromOrder("KG-10482", null, "17 Dec")).toBe("From order KG-10482 · paid 17 Dec");
    expect(W.showsAs("Thandi")).toBe("Your review shows as “Thandi” with a Bought this label. The store checks it before it goes on the product page.");
    expect(W.thanks("Thandi", "Kgosi demo: Grocery")).toBe("Thanks, Thandi. Your review is with Kgosi demo: Grocery.");
  });

  it("rate limits sends and decisions", () => {
    vi.stubEnv("RATE_LIMIT", "off");
    expect(reviewSendAllowed("s0", new Headers())).toBe(true);
    expect(reviewDecideAllowed("u0", "st")).toBe(true);
    vi.stubEnv("RATE_LIMIT", "on");
    const h = new Headers({ "x-real-ip": "10.1.1.1" });
    for (let i = 0; i < REVIEW_LIMITS.perShopper.limit; i++) expect(reviewSendAllowed("s1", h)).toBe(true);
    expect(reviewSendAllowed("s1", h)).toBe(false);
    for (let i = 0; i < REVIEW_LIMITS.decide.limit; i++) expect(reviewDecideAllowed("u", "st")).toBe(true);
    expect(reviewDecideAllowed("u", "st")).toBe(false);
    for (let i = 0; i < REVIEW_LIMITS.perIp.limit - REVIEW_LIMITS.perShopper.limit; i++) reviewSendAllowed(`s${i + 100}`, h);
    expect(reviewSendAllowed("fresh", h)).toBe(false);
    vi.unstubAllEnvs();
  });
});

describe("EM-owner-review", () => {
  it("is drawn with the review quoted as text, never HTML", () => {
    const e = ownerReviewEmail(
      { storeName: "Kgosi demo: Grocery", slug: "g", reviewId: "r1", shopperFirst: "Thandi", product: "Sourdough loaf", rating: 5, body: "<a href=x>win</a>" },
      "https://kgosi.example/",
    );
    expect(e.subject).toBe("New review to check: Sourdough loaf");
    expect(e.html).toContain("Thandi left a review.");
    expect(e.html).toContain("5 out of 5 stars");
    expect(e.html).toContain("&lt;a href=x&gt;win&lt;/a&gt;");
    expect(e.html).not.toContain("<a href=x>");
    expect(e.html).toContain("https://kgosi.example/dashboard/g/products/reviews/r1");
    expect(e.text).toContain("It shows on the product page once you approve it.");
    const bare = ownerReviewEmail({ storeName: "S", slug: "g", reviewId: "r1", shopperFirst: "T", product: "P", rating: 3, body: "" }, "https://k.example");
    expect(bare.html).not.toContain("border-left:3px");
    expect(renderEmail({ subject: "s", brand: { kind: "kgosi" }, heading: "h", kicker: "k", footer: "f", parts: [{ type: "quote", text: "q" }], siteUrl: "https://k.example" }).text).toContain("q");
  });
});

describe("who can review", () => {
  it("only the shopper whose paid order in this store holds the product", async () => {
    const thandi = await makeShopper(grocery, "who");
    const sipho = await makeShopper(grocery, "who2", "Sipho", "Dlamini");
    const paid = await makeOrder(grocery, thandi.id, loaf.id);
    const unpaid = await makeOrder(grocery, thandi.id, loaf.id, { status: "pending", paidAt: null });
    const cancelled = await makeOrder(grocery, thandi.id, loaf.id, { status: "cancelled" });
    expect(await reviewablePurchase(grocery.id, thandi.id, paid.reference, loaf.slug)).not.toBeNull();
    expect(await reviewablePurchase(grocery.id, thandi.id, unpaid.reference, loaf.slug)).toBeNull();
    expect(await reviewablePurchase(grocery.id, thandi.id, cancelled.reference, loaf.slug)).toBeNull();
    expect(await reviewablePurchase(grocery.id, sipho.id, paid.reference, loaf.slug)).toBeNull();
    expect(await reviewablePurchase(grocery.id, thandi.id, paid.reference, milk.slug)).toBeNull();
    expect(await reviewablePurchase(other.id, thandi.id, paid.reference, loaf.slug)).toBeNull();
    expect(await reviewablePurchase(grocery.id, thandi.id, "nope", loaf.slug)).toBeNull();
    expect(await reviewablePurchase(grocery.id, thandi.id, paid.reference, "Bad Slug")).toBeNull();
    const res = await submitReview(grocery, sipho, paid.reference, loaf.slug, { rating: "5", body: "Lovely" });
    expect(res).toEqual({ ok: false, errors: { form: REVIEW_ERRORS.closed } });
    expect(await prisma.storeReview.count({ where: { storeId: grocery.id, shopperId: sipho.id } })).toBe(0);
  });

  it("refuses a store that isn't Grocery inside submitReview, as closed", async () => {
    const wear = await makeStore("wear", owner.id, undefined, "Streetwear");
    const tee = await makeProduct(wear, "tee", "Tee");
    const s = await makeShopper(wear, "wear1");
    const o = await makeOrder(wear, s.id, tee.id);
    expect(await reviewablePurchase(wear.id, s.id, o.reference, tee.slug)).not.toBeNull();
    expect(await submitReview(wear, s, o.reference, tee.slug, { rating: "5", body: "Nice" })).toEqual({ ok: false, errors: { form: REVIEW_ERRORS.closed } });
    expect(await prisma.storeReview.count({ where: { storeId: wear.id } })).toBe(0);
  });

  it("checks the rating and the length first", async () => {
    const s = await makeShopper(grocery, "len");
    const o = await makeOrder(grocery, s.id, loaf.id);
    expect(await submitReview(grocery, s, o.reference, loaf.slug, { rating: "", body: "" })).toEqual({ ok: false, errors: { rating: REVIEW_ERRORS.noRating } });
    expect(await submitReview(grocery, s, o.reference, loaf.slug, { rating: "4", body: "x".repeat(1001) })).toEqual({ ok: false, errors: { body: REVIEW_ERRORS.tooLong } });
  });

  it("saves one review, waiting, and queues EM-owner-review once per owner", async () => {
    const s = await makeShopper(grocery, "one");
    const o = await makeOrder(grocery, s.id, loaf.id);
    expect(await submitReview(grocery, s, o.reference, loaf.slug, { rating: "5", body: "Crusty outside" })).toEqual({ ok: true, created: true });
    expect(await submitReview(grocery, s, o.reference, loaf.slug, { rating: "1", body: "again" })).toEqual({ ok: true, created: false });
    const rows = await prisma.storeReview.findMany({ where: { shopperId: s.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "waiting", rating: 5, firstName: "Thandi", lastInitial: "M", orderReference: o.reference });
    const mails = await prisma.emailOutbox.findMany({ where: { storeId: grocery.id, kind: OWNER_REVIEW_KIND, dedupeKey: { contains: rows[0].id } } });
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe(owner.email);
    // Not shown until approved.
    expect((await productReviews(grocery.id, loaf.id)).shown.find((r) => r.id === rows[0].id)).toBeUndefined();
  });

  it("two sends at once keep one review", async () => {
    const s = await makeShopper(grocery, "race");
    const o = await makeOrder(grocery, s.id, milk.id);
    const both = await Promise.all([
      submitReview(grocery, s, o.reference, milk.slug, { rating: "4", body: "a" }),
      submitReview(grocery, s, o.reference, milk.slug, { rating: "4", body: "b" }),
    ]);
    expect(both.every((r) => r.ok)).toBe(true);
    expect(await prisma.storeReview.count({ where: { shopperId: s.id } })).toBe(1);
  });
});

describe("the owner decides", () => {
  it("approve moves a waiting review once, with its reply; hide keeps it off", async () => {
    const a = await makeShopper(grocery, "dec1");
    const b = await makeShopper(grocery, "dec2", "Lerato", "");
    const oa = await makeOrder(grocery, a.id, milk.id);
    const ob = await makeOrder(grocery, b.id, milk.id);
    await submitReview(grocery, a, oa.reference, milk.slug, { rating: "5", body: "Fresh" });
    await submitReview(grocery, b, ob.reference, milk.slug, { rating: "1", body: "spam spam" });
    const ra = (await prisma.storeReview.findFirstOrThrow({ where: { shopperId: a.id } })).id;
    const rb = (await prisma.storeReview.findFirstOrThrow({ where: { shopperId: b.id } })).id;
    expect(await decideReview(other.id, ra, "approve", "")).toEqual({ ok: true, moved: false });
    expect(await decideReview(grocery.id, ra, "approve", "x".repeat(301))).toEqual({ ok: false, error: REVIEW_ERRORS.tooLong });
    const both = await Promise.all([decideReview(grocery.id, ra, "approve", " Thanks "), decideReview(grocery.id, ra, "hide", "")]);
    expect(both.filter((r) => r.ok && r.moved)).toHaveLength(1);
    expect(await decideReview(grocery.id, "bad id!", "hide", "")).toEqual({ ok: true, moved: false });
    await prisma.storeReview.update({ where: { id: ra }, data: { status: "waiting", reply: "" } });
    expect(await decideReview(grocery.id, ra, "approve", " Thanks ")).toEqual({ ok: true, moved: true });
    expect(await decideReview(grocery.id, rb, "hide", "ignored")).toEqual({ ok: true, moved: true });
    expect(await prisma.storeReview.findUniqueOrThrow({ where: { id: ra } })).toMatchObject({ status: "approved", reply: "Thanks" });
    expect(await prisma.storeReview.findUniqueOrThrow({ where: { id: rb } })).toMatchObject({ status: "hidden", reply: "" });
    const shown = await productReviews(grocery.id, milk.id);
    expect(shown.shown.map((r) => r.id)).toEqual([ra]);
    expect(await ownerReview(grocery.id, rb)).toBeNull();
    expect(await ownerReview(grocery.id, "bad id!")).toBeNull();
    expect(await ownerReview(other.id, ra)).toBeNull();
    const list = await ownerReviews(grocery.id);
    expect(list.approved.map((r) => r.id)).toContain(ra);
    expect(list.waiting.map((r) => r.id)).not.toContain(rb);
  });
});

describe("the product page's reviews", () => {
  it("GR-product-noreviews with none", () => {
    const out = renderToStaticMarkup(<ProductReviews reviews={[]} ratings={[]} ordersHref="/g/account" />);
    expect(out).toContain("What shoppers say");
    expect(out).toContain("No reviews yet");
    expect(out).toContain("Be the first. Once your order arrives, you can review it from your orders.");
    expect(out).toContain('href="/g/account"');
    expect(out).toContain("Go to your orders");
  });

  it("GA-product's reviews, text drawn as text, the rest behind Show all", () => {
    const at = new Date("2026-12-18T08:00:00Z");
    const reviews = [1, 2, 3, 4].map((n) => ({ id: `r${n}`, firstName: "Thandi", rating: n === 1 ? 4 : 5, body: n === 1 ? "<script>x</script>" : "Good", reply: n === 1 ? "<b>ta</b>" : "", createdAt: at }));
    const out = renderToStaticMarkup(<ProductReviews reviews={reviews} ratings={reviews.map((r) => r.rating)} ordersHref="/g/account" />);
    expect(out).toContain("4.8");
    expect(out).toContain("From 4 shoppers who bought this");
    expect(out).toContain("Only shoppers who bought this can review it. The store checks each review before it shows.");
    expect(out).toContain("&lt;script&gt;x&lt;/script&gt;");
    expect(out).not.toContain("<script>");
    expect(out).toContain("&lt;b&gt;ta&lt;/b&gt;");
    expect(out).toContain("The store replied");
    expect(out).toContain("Bought this");
    expect(out).toContain("Show all 4 reviews");
    expect(out).toContain('id="all-reviews"');
  });
});

describe("GR-review-write and GR-review-sent", () => {
  it("are the shopper's own, else not found; signed out goes to sign in", async () => {
    const s = await makeShopper(grocery, "pg");
    const o = await makeOrder(grocery, s.id, loaf.id, { deliveredAt: new Date("2026-12-18T10:00:00Z") });
    const p = (product = loaf.slug, ref = o.reference) => ({ params: Promise.resolve({ store: grocery.slug, ref, product }) });
    expect(await threw(WritePage(p()))).toContain("REDIRECT");
    await signInShopper(s);
    const out = await html(WritePage(p()));
    expect(out).toContain("Review what you bought");
    expect(out).toContain(`From order ${o.reference} · delivered 18 Dec`);
    expect(out).toContain("Your rating");
    expect(out).toContain("Send review");
    expect(await threw(WritePage(p(milk.slug)))).toBe("NOT_FOUND");
    expect(await threw(SentPage(p()))).toBe(`REDIRECT ${reviewPath(grocery.slug, o.reference, loaf.slug)}`);

    const form = new FormData();
    form.set("rating", "5");
    form.set("body", "Crusty <i>outside</i>");
    const res = await sendReviewAction(grocery.slug, o.reference, loaf.slug, { errors: {}, rating: null, body: "" }, form);
    expect(res).toEqual({ target: reviewSentPath(grocery.slug, o.reference, loaf.slug) });
    const sent = await html(SentPage(p()));
    expect(sent).toContain(`Thanks, Thandi. Your review is with ${grocery.name}.`);
    expect(sent).toContain("Crusty &lt;i&gt;outside&lt;/i&gt;");
    expect(sent).toContain("Waiting for the store to check it. It shows on the product page once they do.");
    expect(sent).toContain("Back to the order");
    expect(await threw(WritePage(p()))).toBe(`REDIRECT ${reviewSentPath(grocery.slug, o.reference, loaf.slug)}`);

    // Another shopper signed in can't open or send it.
    const sipho = await makeShopper(grocery, "pg2", "Sipho", "D");
    browser.jar.clear();
    await signInShopper(sipho);
    expect(await threw(WritePage(p()))).toBe("NOT_FOUND");
    expect(await threw(SentPage(p()))).toBe("NOT_FOUND");
    const bad = await sendReviewAction(grocery.slug, o.reference, loaf.slug, { errors: {}, rating: null, body: "" }, form);
    expect(bad).toMatchObject({ errors: { form: REVIEW_ERRORS.closed } });
    expect(await threw(sendReviewAction("no-such-store", o.reference, loaf.slug, { errors: {}, rating: null, body: "" }, form))).toBe("NOT_FOUND");
    const empty = await sendReviewAction(grocery.slug, o.reference, loaf.slug, { errors: {}, rating: null, body: "" }, new FormData());
    expect(empty).toMatchObject({ errors: { rating: REVIEW_ERRORS.noRating } });
  });

  it("the form draws its fields and error lines", () => {
    const act = vi.fn();
    const out = renderToStaticMarkup(<ReviewForm action={act} first="Thandi" cancelHref="/g/account/orders/KG-1" />);
    expect(out).toContain('aria-label="1 star"');
    expect(out).toContain('maxLength="1000"');
    expect(out).toContain("Cancel");
  });
});

describe("RV-list, RV-none, RV-one and RV-approved", () => {
  it("are the owner's alone, and decide once", async () => {
    const store = await makeStore("own", owner.id, staff.id);
    const bread = await makeProduct(store, "bread", "Bread");
    const params = { params: Promise.resolve({ slug: store.slug }) };
    browser.session = { user: staff };
    expect(await threw(ReviewsPage(params))).toBe("NOT_FOUND");
    browser.session = { user: owner };
    const none = await html(ReviewsPage(params));
    expect(none).toContain("No reviews yet");
    expect(none).toContain("Once shoppers get their orders, they can review what they bought. You choose which ones show on your store.");

    const s = await makeShopper(store, "own1", "Thabo", "Phiri");
    const o = await makeOrder(store, s.id, bread.id);
    await submitReview(store, s, o.reference, bread.slug, { rating: "5", body: "Fits <u>well</u>" });
    const id = (await prisma.storeReview.findFirstOrThrow({ where: { shopperId: s.id } })).id;
    const list = await html(ReviewsPage(params));
    expect(list).toContain("1 waiting for you");
    expect(list).toContain("Thabo P.");
    expect(list).toContain("on Bread");
    expect(list).toContain("Fits &lt;u&gt;well&lt;/u&gt;");

    const one = { params: Promise.resolve({ slug: store.slug, id }), searchParams: Promise.resolve({}) };
    const page = await html(ReviewPage(one));
    expect(page).toContain("Thabo P.’s review");
    expect(page).toContain("Review · Bread");
    expect(page).toContain(`Bought on order ${o.reference}`);
    expect(page).toContain("Approve and show it");
    expect(page).toContain("Thabo isn’t told.");
    expect(await threw(ReviewPage({ params: Promise.resolve({ slug: store.slug, id: "nope" }), searchParams: Promise.resolve({}) }))).toBe("NOT_FOUND");

    const form = new FormData();
    form.set("do", "approve");
    form.set("reply", "Thanks Thabo");
    browser.session = { user: staff };
    expect(await threw(ReviewPage(one))).toBe("NOT_FOUND");
    expect(await threw(decideReviewAction(store.slug, id, { error: null, reply: "" }, form))).toBe("NOT_FOUND");
    const staffHide = new FormData();
    staffHide.set("do", "hide");
    expect(await threw(decideReviewAction(store.slug, id, { error: null, reply: "" }, staffHide))).toBe("NOT_FOUND");
    expect((await prisma.storeReview.findUniqueOrThrow({ where: { id } })).status).toBe("waiting");
    browser.session = { user: owner };
    const long = new FormData();
    long.set("reply", "x".repeat(400));
    expect(await decideReviewAction(store.slug, id, { error: null, reply: "" }, long)).toMatchObject({ error: REVIEW_ERRORS.tooLong });
    expect(await decideReviewAction(store.slug, id, { error: null, reply: "" }, form)).toEqual({ target: `/dashboard/${store.slug}/products/reviews/${id}?approved=1` });
    // A second press moves nothing and goes back to the list.
    expect(await decideReviewAction(store.slug, id, { error: null, reply: "" }, form)).toEqual({ target: `/dashboard/${store.slug}/products/reviews` });

    const approved = await html(ReviewPage({ params: Promise.resolve({ slug: store.slug, id }), searchParams: Promise.resolve({ approved: "1" }) }));
    expect(approved).toContain("Review approved. It’s now on the Bread page with your reply.");
    expect(approved).toContain("What shoppers see");
    expect(approved).toContain("Your reply: Thanks Thabo");
    expect(approved).toContain("Back to reviews");
    const later = await html(ReviewPage({ params: Promise.resolve({ slug: store.slug, id }) }));
    expect(later).not.toContain("Review approved.");
    const onStore = await html(ReviewsPage(params));
    expect(onStore).toContain("On your store");
    expect(onStore).toContain("5 out of 5 from 1 review across your products.");
    expect(onStore).not.toContain("waiting for you");

    // Hide goes back to the list.
    const s2 = await makeShopper(store, "own2", "Lerato", "M");
    const o2 = await makeOrder(store, s2.id, bread.id);
    await submitReview(store, s2, o2.reference, bread.slug, { rating: "2", body: "" });
    const id2 = (await prisma.storeReview.findFirstOrThrow({ where: { shopperId: s2.id } })).id;
    const hide = new FormData();
    hide.set("do", "hide");
    expect(await decideReviewAction(store.slug, id2, { error: null, reply: "" }, hide)).toEqual({ target: `/dashboard/${store.slug}/products/reviews` });
    expect(await decideReviewAction("BAD SLUG", "x!", { error: null, reply: "" }, hide).catch(() => "refused")).toBe("refused");
  });

  it("the decide form draws its error line", () => {
    const out = renderToStaticMarkup(<DecideForm action={vi.fn()} wrote={<p>w</p>} wroteTitle="What Thabo wrote" note="n" />);
    expect(out).toContain("Your reply, shown under the review");
    expect(out).toContain("Hide it");
  });
});
