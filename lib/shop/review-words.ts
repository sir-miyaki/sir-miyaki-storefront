// The words and limits of product reviews (step 13: RV-list, RV-one,
// RV-approved, RV-none, GA-product's reviews, GR-product-noreviews,
// GR-review-write, GR-review-sent). Pure and client-safe: the review form
// imports it. Every line here is drawn on those screens, word for word,
// unless its note says it is a stand-in.

export const REVIEW_MAX = { body: 1000, reply: 300 } as const;
/** GA-product draws three reviews, then "Show all 12 reviews". */
export const REVIEWS_SHOWN = 3;
/** The most reviews the product page and each owner list read at once. */
export const REVIEWS_READ = 100;

export const REVIEW_ERRORS = {
  /** Approved 28 Dec: under a field that is too long. */
  tooLong: "Make this shorter.",
  /** Not drawn (no rating picked): a plain stand-in. */
  noRating: "Choose a rating.",
  /** Not drawn (the store or product went away mid-way): a plain stand-in. */
  closed: "You can’t review this right now.",
} as const;

/** "5 out of 5 stars" (the stars' hidden words). */
export const starsWords = (rating: number) => `${rating} out of 5 stars`;
/** GR-review-write: "5 out of 5". */
export const ratingWords = (rating: number) => `${rating} out of 5`;
/** "1 star", "2 stars" (the rating radios' names). */
export const starLabel = (n: number) => `${n} ${n === 1 ? "star" : "stars"}`;

/** A rating from 1 to 5 in a form, else null. */
export function readRating(v: unknown): number | null {
  if (typeof v !== "string" || !/^[1-5]$/.test(v)) return null;
  return Number(v);
}

/** Text from a form, trimmed, with control characters (bar line breaks)
 *  taken out, so nothing odd is kept or shown. */
export function cleanText(v: unknown): string {
  if (typeof v !== "string") return "";
  // eslint-disable-next-line no-control-regex -- removing control characters is the point
  return v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "").trim();
}

/** The owner's view of a name: "Lerato M." (RV-list). */
export function ownerName(first: string, lastInitial: string): string {
  return lastInitial ? `${first} ${lastInitial}.` : first;
}

/** One decimal: "4.5", "4.7"; a whole number keeps its ".0" off ("5"). */
export function average(ratings: number[]): string {
  if (ratings.length === 0) return "0";
  const avg = Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10;
  return Number.isInteger(avg) ? String(avg) : avg.toFixed(1);
}

/** RV-list: "4.5 out of 5 from 18 reviews across your products." */
export const storeSummary = (avg: string, count: number) => `${avg} out of 5 from ${count} ${count === 1 ? "review" : "reviews"} across your products.`;
/** RV-list: "2 waiting for you". */
export const waitingCount = (n: number) => `${n} waiting for you`;
/** GA-product: "From 12 shoppers who bought this". */
export const fromShoppers = (n: number) => `From ${n} ${n === 1 ? "shopper" : "shoppers"} who bought this`;
/** GA-product: "Show all 12 reviews". */
export const showAll = (n: number) => `Show all ${n} reviews`;

/** The count of each rating, 5 down to 1, and its share of the bar (GA-product). */
export function ratingBars(ratings: number[]): { stars: number; count: number; width: string }[] {
  return [5, 4, 3, 2, 1].map((stars) => {
    const count = ratings.filter((r) => r === stars).length;
    const width = ratings.length === 0 ? "0%" : `${Math.round((count / ratings.length) * 100)}%`;
    return { stars, count, width };
  });
}

export const REVIEW_WORDS = {
  listKick: "Products · Reviews",
  listTitle: "Reviews",
  listLead: "Only shoppers who bought something can review it. A review shows on your store once you approve it.",
  waiting: "Waiting for you",
  onStore: "On your store",
  noneTitle: "No reviews yet",
  noneLead: "Once shoppers get their orders, they can review what they bought. You choose which ones show on your store.",
  oneTitle: (first: string, lastInitial: string) => `${ownerName(first, lastInitial)}’s review`,
  oneKick: (product: string) => `Review · ${product}`,
  wrote: (first: string) => `What ${first} wrote`,
  bought: "Bought this",
  boughtOn: (reference: string, day: string) => `Bought on order ${reference} · reviewed ${day}`,
  replyTitle: "Reply (optional)",
  replyLabel: "Your reply, shown under the review",
  replyHint: "Shoppers see your reply on the product page.",
  approve: "Approve and show it",
  hide: "Hide it",
  hideNote: (first: string) =>
    `Hiding keeps it off your store. ${first} isn’t told. Hide reviews that are rude, spam or about something else, not ones that are just unhappy.`,
  /** RV-approved. Not drawn without a reply: the same line ending at the page. */
  approved: (product: string, withReply: boolean) => `Review approved. It’s now on the ${product} page${withReply ? " with your reply" : ""}.`,
  shoppersSee: "What shoppers see",
  yourReply: (reply: string) => `Your reply: ${reply}`,
  backToReviews: "Back to reviews",
  // The store's product page (GA-product, GR-product-noreviews).
  pdpKick: "Reviews",
  pdpTitle: "What shoppers say",
  outOf5: "out of 5",
  onlyBuyers: "Only shoppers who bought this can review it. The store checks each review before it shows.",
  storeReplied: "The store replied",
  pdpNone: "No reviews yet",
  pdpNoneLead: "Be the first. Once your order arrives, you can review it from your orders.",
  goToOrders: "Go to your orders",
  // GR-review-write and GR-review-sent.
  writeTitle: "Review what you bought",
  /** "From order KG-10482 · delivered 18 Dec"; a paid order not yet
   *  delivered (not drawn) reads "paid 18 Dec". */
  fromOrder: (reference: string, delivered: string | null, paid: string) => `From order ${reference} · ${delivered ? `delivered ${delivered}` : `paid ${paid}`}`,
  yourRating: "Your rating",
  yourReview: "Your review",
  showsAs: (first: string) => `Your review shows as “${first}” with a Bought this label. The store checks it before it goes on the product page.`,
  send: "Send review",
  cancel: "Cancel",
  sentTitle: "Review sent",
  thanks: (first: string, store: string) => `Thanks, ${first}. Your review is with ${store}.`,
  waitingCheck: "Waiting for the store to check it. It shows on the product page once they do.",
  /** Not drawn (the store already approved it): a plain stand-in. */
  onPage: "It’s on the product page.",
  backToOrder: "Back to the order",
  continueShopping: "Continue shopping",
} as const;
