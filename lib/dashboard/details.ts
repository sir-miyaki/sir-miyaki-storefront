// Settings > Store details and Settings > Delivery (build plan step 4;
// designs OS-details-full, OS-details-saved, OS-details-error, OS-delivery,
// phone and computer). Today's rules from lib/dashboard/settings.ts are kept
// where they still apply; the colours, fonts and logo live in Look, and
// PayFast stays on the older settings page until its screens are built.
import type { Prisma, Store } from "@prisma/client";
import { prisma } from "@/lib/db";
import { MAX_DELIVERY_CENTS } from "./settings";
import { STORE_KINDS } from "./stores";
import { centsToInput, echo, httpsProblem, parseRandToCents, str, type FormState, type Raw } from "./forms";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FB_HOSTS = /(^|\.)facebook\.com$/i;
/** Longest text taken from any one field before it is checked. */
const MAX_FIELD = 5000;
/** A rand amount past R9,999,999.99, the most "Free delivery from" takes. */
const TOO_MANY_DIGITS = /^\d{8,}(\.\d{1,2})?$/;

/** The fields each tab's form sends, in the order the design draws them. */
export const DETAILS_FIELDS = ["name", "tagline", "kind", "about", "contactEmail", "whatsapp", "instagram", "facebook"] as const;
export const DELIVERY_FIELDS = ["delivery", "freeFrom"] as const;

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
  freeFrom: "free delivery amount",
};

/** "Fix the email address, then press Save again." (OS-details-error). */
export function fixLine(errors: Record<string, string>, order: readonly string[]): string {
  const names = order.filter((k) => errors[k]).map((k) => FIELD_NAMES[k]);
  const list = names.length <= 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `Fix the ${list}, then press Save again.`;
}

export type DetailsView = Record<(typeof DETAILS_FIELDS)[number], string>;

export function detailsView(store: Store): DetailsView {
  return {
    name: store.name,
    tagline: store.tagline,
    kind: store.kind,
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
  if (!name) errors.name = "Give your store a name.";
  else if (name.length > 80) errors.name = "Keep the name under 80 characters.";

  const tagline = field(raw, "tagline");
  if (tagline.length > 140) errors.tagline = "Keep the tagline under 140 characters.";
  const about = field(raw, "about");
  if (about.length > 2000) errors.about = "Keep this under 2,000 characters.";

  const kind = field(raw, "kind");
  if (!(STORE_KINDS as readonly string[]).includes(kind)) errors.kind = "Pick what your store sells.";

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

export interface DeliveryView {
  delivery: string;
  freeFrom: string;
}

/** "R80" and "R600", as drawn (OS-delivery). */
export function deliveryView(store: Pick<Store, "deliveryCents" | "freeDeliveryFromCents">): DeliveryView {
  return {
    delivery: `R${centsToInput(store.deliveryCents)}`,
    freeFrom: store.freeDeliveryFromCents === null ? "" : `R${centsToInput(store.freeDeliveryFromCents)}`,
  };
}

export function parseDelivery(raw: Raw) {
  const errors: Record<string, string> = {};
  const deliveryCents = parseRandToCents(field(raw, "delivery") || "0");
  if (deliveryCents === null) errors.delivery = "Enter the fee in rand, like 80 or 99.50.";
  else if (deliveryCents > MAX_DELIVERY_CENTS) errors.delivery = "That delivery fee is too high.";

  const freeText = field(raw, "freeFrom");
  let freeFrom: number | null = null;
  if (freeText) {
    freeFrom = parseRandToCents(freeText);
    // Amounts take at most 7 rand digits (R9,999,999.99); a longer number
    // gets the same "too high" line the fee does.
    if (freeFrom === null && TOO_MANY_DIGITS.test(freeText.trim().replace(/^r\s*/i, "").replace(/[\s\u00a0]/g, ""))) {
      errors.freeFrom = "That delivery fee is too high.";
    } else if (freeFrom === null || freeFrom === 0) errors.freeFrom = "Enter an amount in rand, like 600, or leave it empty.";
  }

  if (Object.keys(errors).length > 0) return { ok: false as const, errors };
  return { ok: true as const, data: { deliveryCents: deliveryCents!, freeDeliveryFromCents: freeFrom } satisfies Prisma.StoreUpdateInput };
}

export type SaveResult = { ok: true } | ({ ok: false } & FormState);

function failed(raw: Raw, errors: Record<string, string>, order: readonly string[]): SaveResult {
  return { ok: false, errors, values: echo(raw), message: fixLine(errors, order) };
}

export async function saveDetails(store: Pick<Store, "id">, raw: Raw): Promise<SaveResult> {
  const parsed = parseDetails(raw);
  if (!parsed.ok) return failed(raw, parsed.errors, DETAILS_FIELDS);
  await prisma.store.update({ where: { id: store.id }, data: parsed.data });
  return { ok: true };
}

export async function saveDelivery(store: Pick<Store, "id">, raw: Raw): Promise<SaveResult> {
  const parsed = parseDelivery(raw);
  if (!parsed.ok) return failed(raw, parsed.errors, DELIVERY_FIELDS);
  await prisma.store.update({ where: { id: store.id }, data: parsed.data });
  return { ok: true };
}
