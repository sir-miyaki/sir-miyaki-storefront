// Settings > Store details and Settings > Delivery (build plan step 4;
// designs OS-details-full, OS-details-saved, OS-details-error, OS-delivery,
// phone and computer). Today's rules from lib/dashboard/settings.ts are kept
// where they still apply; the colours, fonts and logo live in Look, and
// PayFast stays on the older settings page until its screens are built.
import type { Prisma, Store } from "@prisma/client";
import { prisma } from "@/lib/db";
import { MAX_DELIVERY_CENTS } from "./settings";
import { SELL_KINDS } from "./stores";
import { randLabel, withCommas, type DeliveryView } from "./delivery-lines";
import { centsToInput, checked, echo, httpsProblem, parseRandToCents, str, type FormState, type Raw } from "./forms";

export { SELL_KINDS };

/** A store's kind from sign-up's older list, shown as the nearest approved one. */
export const OLDER_KINDS: Record<string, (typeof SELL_KINDS)[number]> = {
  Clothing: "Clothes and shoes",
  Food: "Bakery and food",
  Beauty: "Beauty",
  Crafts: "Gifts",
  Home: "Home and décor",
  Other: "Something else",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FB_HOSTS = /(^|\.)facebook\.com$/i;
/** Longest text taken from any one field before it is checked. */
const MAX_FIELD = 5000;
/** A rand amount past R9,999,999.99, the most "Free delivery from" takes. */
const TOO_MANY_DIGITS = /^\d{8,}(\.\d{1,2})?$/;

/** The fields each tab's form sends, in the order the design draws them. */
export const DETAILS_FIELDS = ["name", "tagline", "kind", "about", "contactEmail", "whatsapp", "instagram", "facebook"] as const;
export const DELIVERY_FIELDS = ["delivery", "freeFrom", "deliveryTime", "collectionWhere", "collectionWhen"] as const;

export function sellKind(kind: string): string {
  if ((SELL_KINDS as readonly string[]).includes(kind)) return kind;
  return OLDER_KINDS[kind] ?? "Something else";
}

/** How the banner names a field (OS-details-error: "Fix the email address"). */
export const FIELD_NAMES: Record<string, string> = {
  name: "store name",
  tagline: "tagline",
  kind: "what you sell",
  about: "about your store",
  contactEmail: "email address",
  whatsapp: "WhatsApp number",
  instagram: "Instagram name",
  facebook: "Facebook page",
  delivery: "delivery fee",
  freeFrom: "amount for free delivery",
  deliveryTime: "delivery time",
  collectionWhere: "collection address",
  collectionWhen: "collection times",
};

/** "Fix the email address, then press Save again." (OS-details-error). */
export function fixLine(errors: Record<string, string>, order: readonly string[], button = "Save"): string {
  const keys = order.filter((k) => errors[k]);
  // OS-details-error-name (28 Dec): "Add your store’s name, then press Save again."
  if (keys.length === 1 && keys[0] === "name" && errors.name === NAME_MISSING) return `Add your store’s name, then press ${button} again.`;
  // OS-delivery-collect-error: only collection's where or when is missing.
  // With one of them empty, the line names only that one (approved 28 Dec).
  if (keys.length > 0 && keys.every((k) => errors[k] === WHERE_MISSING || errors[k] === WHEN_MISSING)) {
    const where = keys.some((k) => errors[k] === WHERE_MISSING);
    const when = keys.some((k) => errors[k] === WHEN_MISSING);
    if (where && !when) return COLLECT_FIX_WHERE;
    if (when && !where) return COLLECT_FIX_WHEN;
    return COLLECT_FIX;
  }
  const names = keys.map((k) => FIELD_NAMES[k]);
  const list = names.length <= 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `Fix the ${list}, then press ${button} again.`;
}

/** Under a field past its limit (approved 28 Dec). Each field keeps its own
 *  limit: store name 80, tagline 140, about 2,000, delivery time 80, where 200,
 *  when 120 characters. */
export const TOO_LONG = "Make this shorter.";
/** Collection ticked with where or when left empty (OS-delivery-collect-error). */
export const WHERE_MISSING = "Add the address shoppers collect from.";
export const WHEN_MISSING = "Add the days and times shoppers can collect.";
const COLLECT_FIX = "Add where and when shoppers can collect, then press Save delivery again.";
const COLLECT_FIX_WHERE = "Add where shoppers collect from, then press Save delivery again.";
const COLLECT_FIX_WHEN = "Add when shoppers can collect, then press Save delivery again.";

/** Under the empty store name (OS-details-error-name). */
export const NAME_MISSING = "Add your store’s name.";

export type DetailsView = Record<(typeof DETAILS_FIELDS)[number], string>;

export function detailsView(store: Store): DetailsView {
  return {
    name: store.name,
    tagline: store.tagline,
    kind: sellKind(store.kind),
    about: store.about,
    contactEmail: store.contactEmail ?? "",
    whatsapp: store.whatsapp ?? "",
    instagram: store.instagram ? `@${store.instagram}` : "",
    // Shown as drawn: "facebook.com/kgosistreetwear".
    facebook: (store.facebook ?? "").replace(/^https:\/\/(www\.)?/i, ""),
  };
}

/** "kgosi.shop/streetwear": the store's web address, read-only (OS-details-full). */
export const webAddress = (slug: string) => `kgosi.shop/${slug}`;

function field(raw: Raw, key: string): string {
  return str(raw, key).slice(0, MAX_FIELD);
}
const optional = (v: string) => (v === "" ? null : v);

export function parseDetails(raw: Raw) {
  const errors: Record<string, string> = {};
  const name = field(raw, "name");
  if (!name) errors.name = NAME_MISSING;
  else if (name.length > 80) errors.name = TOO_LONG;

  const tagline = field(raw, "tagline");
  if (tagline.length > 140) errors.tagline = TOO_LONG;
  const about = field(raw, "about");
  if (about.length > 2000) errors.about = TOO_LONG;

  const kind = field(raw, "kind");
  if (!(SELL_KINDS as readonly string[]).includes(kind)) errors.kind = "Pick what your store sells.";

  const contactEmail = field(raw, "contactEmail").toLowerCase();
  // "All optional except the email" (OS-details-full).
  if (!contactEmail || contactEmail.length > 200 || !EMAIL_RE.test(contactEmail)) {
    errors.contactEmail = "Enter an email address like name@example.com.";
  }

  const whatsapp = field(raw, "whatsapp");
  if (whatsapp && !/^[0-9+ ]{1,20}$/.test(whatsapp)) errors.whatsapp = "Use numbers, + and spaces only (up to 20).";

  const instagram = field(raw, "instagram").replace(/^@/, "");
  if (instagram && !/^[A-Za-z0-9._]{1,30}$/.test(instagram)) {
    errors.instagram = "Use your handle only, like my.store (letters, numbers, dots, underscores).";
  }

  // Typed as drawn ("facebook.com/…") or with https:// in front.
  let facebook = field(raw, "facebook");
  if (facebook) {
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(facebook)) facebook = `https://${facebook}`;
    const p = httpsProblem(facebook);
    if (p) errors.facebook = p;
    else if (!FB_HOSTS.test(new URL(facebook).hostname)) errors.facebook = "Use your page's facebook.com address.";
  }

  if (Object.keys(errors).length > 0) return { ok: false as const, errors };
  const data: Prisma.StoreUpdateInput = {
    name,
    tagline,
    kind,
    about,
    contactEmail,
    whatsapp: optional(whatsapp),
    instagram: optional(instagram),
    facebook: optional(facebook),
  };
  return { ok: true as const, data };
}

export { checkoutLines, freeDeliveryLine, randLabel, withCommas, type DeliveryView } from "./delivery-lines";

/** "95" and "1,500", as drawn (OS-delivery, 18 Dec). */
export function deliveryView(
  store: Pick<Store, "deliveryCents" | "freeDeliveryFromCents" | "deliveryTime" | "collectionOn" | "collectionWhere" | "collectionWhen">,
): DeliveryView {
  return {
    delivery: withCommas(centsToInput(store.deliveryCents)),
    freeFrom: store.freeDeliveryFromCents === null ? "" : withCommas(centsToInput(store.freeDeliveryFromCents)),
    deliveryTime: store.deliveryTime,
    collectionOn: store.collectionOn ? "on" : "",
    collectionWhere: store.collectionWhere,
    collectionWhen: store.collectionWhen,
  };
}

const rand = (raw: Raw, key: string) => field(raw, key).replace(/,/g, "");

export function parseDelivery(raw: Raw) {
  const errors: Record<string, string> = {};
  const deliveryCents = parseRandToCents(rand(raw, "delivery") || "0");
  if (deliveryCents === null) errors.delivery = "Enter the fee in rand, like 80 or 99.50.";
  else if (deliveryCents > MAX_DELIVERY_CENTS) errors.delivery = "That delivery fee is too high.";

  const freeText = rand(raw, "freeFrom");
  let freeFrom: number | null = null;
  if (freeText) {
    freeFrom = parseRandToCents(freeText);
    // Amounts take at most 7 rand digits (R9,999,999.99); a longer number
    // gets its own approved "too high" line (28 Dec).
    if (freeFrom === null && TOO_MANY_DIGITS.test(freeText.trim().replace(/^r\s*/i, "").replace(/[\s\u00a0]/g, ""))) {
      errors.freeFrom = "That amount is too high. Use R9,999,999.99 or less.";
    } else if (freeFrom === null || freeFrom === 0) errors.freeFrom = "Enter an amount in rand, like 600, or leave it empty.";
    else if (deliveryCents !== null && !errors.delivery && freeFrom <= deliveryCents) {
      // OS-delivery-error (28 Dec).
      errors.freeFrom = `Set this above your delivery fee of ${randLabel(deliveryCents)}, or leave it empty.`;
    }
  }

  const deliveryTime = field(raw, "deliveryTime");
  if (deliveryTime.length > 80) errors.deliveryTime = TOO_LONG;
  const collectionOn = checked(raw, "collectionOn");
  const collectionWhere = field(raw, "collectionWhere");
  if (collectionWhere.length > 200) errors.collectionWhere = TOO_LONG;
  else if (collectionOn && !collectionWhere) errors.collectionWhere = WHERE_MISSING;
  const collectionWhen = field(raw, "collectionWhen");
  if (collectionWhen.length > 120) errors.collectionWhen = TOO_LONG;
  else if (collectionOn && !collectionWhen) errors.collectionWhen = WHEN_MISSING;

  if (Object.keys(errors).length > 0) return { ok: false as const, errors };
  return {
    ok: true as const,
    data: {
      deliveryCents: deliveryCents!,
      freeDeliveryFromCents: freeFrom,
      deliveryTime,
      collectionOn,
      collectionWhere,
      collectionWhen,
    } satisfies Prisma.StoreUpdateInput,
  };
}

export type SaveResult = { ok: true } | ({ ok: false } & FormState);

function failed(raw: Raw, errors: Record<string, string>, order: readonly string[], button = "Save"): SaveResult {
  return { ok: false, errors, values: echo(raw), message: fixLine(errors, order, button) };
}

export async function saveDetails(store: Pick<Store, "id">, raw: Raw): Promise<SaveResult> {
  const parsed = parseDetails(raw);
  if (!parsed.ok) return failed(raw, parsed.errors, DETAILS_FIELDS);
  await prisma.store.update({ where: { id: store.id }, data: parsed.data });
  return { ok: true };
}

export async function saveDelivery(store: Pick<Store, "id">, raw: Raw): Promise<SaveResult> {
  const parsed = parseDelivery(raw);
  if (!parsed.ok) return failed(raw, { ...parsed.errors }, DELIVERY_FIELDS, "Save delivery");
  await prisma.store.update({ where: { id: store.id }, data: parsed.data });
  return { ok: true };
}
