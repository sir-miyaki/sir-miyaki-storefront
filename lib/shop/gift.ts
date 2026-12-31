// The gift stores' shared gift choice (step 16, GF-gift, GF-bag, GF-product,
// TY-product, TY-gift, TY-bag, approved): gift wrap and a card with a
// message, hide prices on the packing slip, send to another address, the
// "Send it ahead" choice, and the words each screen draws for them. The
// browser keeps only the shopper's choices (which wrap, the message, the
// ticks); every price is the store's own, worked out on the server again at
// checkout (lib/shop/checkout.ts). Pure and client-safe.
import { formatRand } from "@/lib/plans";

/** What the shopper chose, as the browser keeps it. */
export interface GiftChoice {
  /** The store's wrap picked ("" for no gift). */
  wrapId: string;
  /** The card's message, plain text. */
  message: string;
  hidePrices: boolean;
  otherAddress: boolean;
  /** The product the gift is for (TY-gift, TY-bag), or "" for the whole order. */
  forProductId: string;
  /** GF-bag's "Send the candle ahead". */
  ahead: boolean;
}

export const NO_GIFT: GiftChoice = { wrapId: "", message: "", hidePrices: false, otherAddress: false, forProductId: "", ahead: false };

/** The longest message the browser keeps; each store's own cap is lower. */
export const MESSAGE_KEEP = 400;
/** The highest cap a store may set on its message. */
export const MESSAGE_MAX = 300;

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
// Control characters other than a line break are never kept.
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2066-\u2069\uFEFF]/g;

/** Cleans whatever the browser had stored. */
export function sanitizeGift(raw: unknown): GiftChoice {
  if (!raw || typeof raw !== "object") return { ...NO_GIFT };
  const r = raw as Record<string, unknown>;
  const id = (v: unknown) => (typeof v === "string" && ID_RE.test(v) ? v : "");
  return {
    wrapId: id(r.wrapId),
    message: typeof r.message === "string" ? r.message.replace(CONTROL_RE, "").slice(0, MESSAGE_KEEP) : "",
    hidePrices: r.hidePrices === true,
    otherAddress: r.otherAddress === true,
    forProductId: id(r.forProductId),
    ahead: r.ahead === true,
  };
}

/** A message as the order keeps it: no control characters, spaces at the
 *  ends trimmed, at most two line breaks in a row. */
export function cleanMessage(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL_RE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** How many letters a message has, as the counter counts them. */
export function letters(text: string): number {
  return [...text].length;
}

/** The approved line under a field that is too long. */
export const TOO_LONG = "Make this shorter.";

export const giftKey = (slug: string) => `kgosi-gift:${slug}`;
export const GIFT_EVENT = "kgosi-gift-change";

export function readGift(slug: string): GiftChoice {
  if (typeof window === "undefined") return { ...NO_GIFT };
  try {
    return sanitizeGift(JSON.parse(window.localStorage.getItem(giftKey(slug)) ?? "null"));
  } catch {
    return { ...NO_GIFT };
  }
}

export function writeGift(slug: string, choice: GiftChoice): void {
  if (typeof window === "undefined") return;
  const clean = sanitizeGift(choice);
  try {
    window.localStorage.setItem(giftKey(slug), JSON.stringify(clean));
  } catch {
    // Storage full or blocked: the choice just won't persist.
  }
  window.dispatchEvent(new CustomEvent(GIFT_EVENT, { detail: { slug } }));
}

/** One wrap a store offers, as its pages show it. */
export interface GiftWrap {
  id: string;
  name: string;
  line: string;
  priceCents: number;
}

/** The wrap the bag's and the product page's one tick picks: the first with a price. */
export function defaultWrap(wraps: readonly GiftWrap[]): GiftWrap | null {
  return wraps.find((w) => w.priceCents > 0) ?? wraps[0] ?? null;
}

/** GF-gift's radio label: "Kraft paper and string, R35", or "No wrapping". */
export const wrapLabel = (w: GiftWrap) => (w.priceCents > 0 ? `${w.name}, ${formatRand(w.priceCents)}` : w.name);

/** GF-bag's and TY-product's tick: "Gift wrap and a card, R35". */
export const giftTick = (cents: number) => `Gift wrap and a card, ${formatRand(cents)}`;

/** The summary row for the wrap, in the bag, at checkout and on the order. */
export const GIFT_ROW = "Gift wrap and card";

/** GF-product's box: "Add gift wrap for R35 and a handwritten card in the next step." */
export const giftBoxText = (cents: number) => `Add gift wrap for ${formatRand(cents)} and a handwritten card in the next step.`;

/** "Your message (up to 200 letters)", "Message for the card (up to 150 letters)". */
export const messageLabel = (label: string, max: number) => `${label} (up to ${max} letters)`;

/** "61 of 200 letters used. We write it by hand on the card." */
export const lettersUsed = (n: number, max: number, note: string) => `${n} of ${max} letters used.${note ? ` ${note}` : ""}`;

/** GF-product's name field: "Name on the mug (free, up to 12 letters)". */
export const nameLabel = (label: string, max: number) => `${label} (free, up to ${max} letters)`;

/** GF-bag's "Send the candle ahead, R65". */
export const aheadTick = (short: string, cents: number) => `Send the ${short} ahead, ${formatRand(cents)}`;

/** The summary row for it: "Send the candle ahead" (no drawing shows it ticked). */
export const aheadRow = (short: string) => `Send the ${short} ahead`;

/** "It arrives in 2 to 3 working days. The mug follows when it is made." */
export const aheadNote = (days: string, madeShort: string) => `It arrives in ${days}. The ${madeShort} follows when it is made.`;

/** GF-bag's line: "Made to order: 5 working days, then delivery." */
export const madeLine = (days: number) => `Made to order: ${days} working days, then delivery.`;

/** GF-product's box: "Made for you in 5 working days". */
export const madeTitle = (days: number) => `Made for you in ${days} working days`;

/** "Then 2 to 3 working days to deliver, so it arrives in about 8 working days. The bag shows the exact day." */
export const madeText = (deliveryTime: string, total: number) =>
  `Then ${deliveryTime} to deliver, so it arrives in about ${total} working days. The bag shows the exact day.`;

/** GF-bag's summary: "In about 8 working days". */
export const aboutDays = (n: number) => `In about ${n} working days`;

/** TY-bag's line on the wrapped piece. */
export const GIFT_ADDED = "Gift wrap and a card added.";

/** TY-gift's button: "Add the train as a gift · R450", and its line. */
export const addAsGift = (short: string, cents: number) => `Add the ${short} as a gift · ${formatRand(cents)}`;
export const addAsGiftLine = (short: string, cents: number, wrapCents: number) =>
  `${formatRand(cents)} for the ${short} and ${formatRand(wrapCents)} for gift wrap and the card.`;

/** The day a parcel arrives: n working days (Monday to Friday) after now, in
 *  South Africa's time, as "Tuesday 22 Dec". */
export function arrivalDay(now: Date, workingDays: number): string {
  const sast = new Date(now.getTime() + 2 * 60 * 60_000);
  const d = new Date(Date.UTC(sast.getUTCFullYear(), sast.getUTCMonth(), sast.getUTCDate()));
  let left = Math.max(0, Math.floor(workingDays));
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) left--;
  }
  const weekday = d.toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
  const month = d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
  return `${weekday} ${d.getUTCDate()} ${month}`;
}

/** What the server charges for the gift choice on an order. */
export interface GiftCharge {
  wrap: { name: string; cents: number } | null;
  message: string;
  hidePrices: boolean;
  otherAddress: boolean;
  /** The product name the gift is for, or "". */
  forName: string;
  aheadCents: number;
}

export const NO_CHARGE: GiftCharge = { wrap: null, message: "", hidePrices: false, otherAddress: false, forName: "", aheadCents: 0 };

/** The store's gift settings as the server reads them. */
export interface GiftStore {
  wraps: readonly GiftWrap[];
  messageMax: number;
  splitShipCents: number | null;
}

/** Works out the gift choice for an order from the store's own wraps and
 *  fees: an unknown wrap is no gift, a message past the store's cap is
 *  refused, "Send it ahead" only counts when the order holds pieces that are
 *  ready and pieces that are made first, and the piece the gift is for must
 *  be in the order. */
export function chargeGift(
  store: GiftStore,
  choice: GiftChoice,
  lines: readonly { productId: string; name: string; made: boolean }[],
): { ok: true; charge: GiftCharge } | { ok: false; error: string } {
  const aheadOn = choice.ahead && (store.splitShipCents ?? 0) > 0 && lines.some((l) => l.made) && lines.some((l) => !l.made);
  const aheadCents = aheadOn ? store.splitShipCents! : 0;
  const wrap = store.messageMax > 0 ? store.wraps.find((w) => w.id === choice.wrapId) : undefined;
  if (!wrap) return { ok: true, charge: { ...NO_CHARGE, aheadCents } };
  const message = cleanMessage(choice.message);
  const max = Math.min(store.messageMax, MESSAGE_MAX);
  if (letters(message) > max) return { ok: false, error: TOO_LONG };
  const forName = choice.forProductId ? (lines.find((l) => l.productId === choice.forProductId)?.name ?? "") : "";
  return {
    ok: true,
    charge: {
      wrap: { name: wrap.name, cents: Math.max(0, wrap.priceCents) },
      message,
      hidePrices: choice.hidePrices,
      otherAddress: choice.otherAddress,
      forName,
      aheadCents,
    },
  };
}

/** The order's row for the "Send it ahead" fee, on its papers and pages (no
 *  drawing shows an order with it; a plain stand-in). */
export const AHEAD_ORDER_ROW = "Send it ahead";

/** An order's gift rows after its items: the wrap and the "Send it ahead" fee. */
export function giftRows(o: { giftWrapCents?: number; splitShipCents?: number }): { label: string; cents: number }[] {
  return [
    ...((o.giftWrapCents ?? 0) > 0 ? [{ label: GIFT_ROW, cents: o.giftWrapCents! }] : []),
    ...((o.splitShipCents ?? 0) > 0 ? [{ label: AHEAD_ORDER_ROW, cents: o.splitShipCents! }] : []),
  ];
}

/** The owner's order page's gift lines (no drawing shows them; a plain stand-in). */
export function giftLines(o: { giftWrapName: string; giftMessage: string; giftHidePrices: boolean; giftOtherAddress: boolean; giftFor: string; splitShipCents: number }): string[] {
  if (!o.giftWrapName && o.splitShipCents <= 0) return [];
  return [
    o.giftWrapName ? `Gift: ${o.giftWrapName}${o.giftFor ? `, for ${o.giftFor}` : ""}` : "",
    o.giftMessage ? `Card: ${o.giftMessage}` : "",
    o.giftWrapName && o.giftHidePrices ? "Hide prices on the packing slip" : "",
    o.giftWrapName && o.giftOtherAddress ? "Sending to a different address" : "",
    o.splitShipCents > 0 ? `${AHEAD_ORDER_ROW}: ready pieces go first` : "",
  ].filter(Boolean);
}
