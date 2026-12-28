// Store settings (owner only). The PayFast passphrase is write-only: it is
// encrypted on save and never sent back to the browser.
import type { Prisma, Store } from "@prisma/client";
import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { payfastMode } from "@/lib/payfast";
import { storeMerchant, type PaySource } from "@/lib/store-pay";
// Store details (step 4) saves the 28 Dec "What you sell" list.
import { SELL_KINDS, STORE_KINDS } from "./stores";
import { isOwnLogoPath } from "./logo-check";
import { centsToInput, checked, echo, HEX_RE, httpsProblem, parseRandToCents, str, type FormState, type Raw } from "./forms";

export const FONT_PAIRINGS = [
  { id: "classic", label: "Classic (serif headings)" },
  { id: "modern", label: "Modern (clean sans-serif)" },
  { id: "mono", label: "Mono (typewriter labels)" },
] as const;

export const MAX_DELIVERY_CENTS = 1_000_000; // R10,000

/** Everything the settings form may show. No passphrase, ever. */
export interface SettingsView {
  name: string;
  tagline: string;
  about: string;
  kind: string;
  colorPrimary: string;
  colorAccent: string;
  colorBackground: string;
  fontPairing: string;
  logoUrl: string;
  contactEmail: string;
  whatsapp: string;
  instagram: string;
  facebook: string;
  delivery: string;
  payfastMerchantId: string;
  payfastMerchantKey: string;
  usePlatformSandbox: boolean;
  hasPassphrase: boolean;
}

export function settingsView(store: Store): SettingsView {
  return {
    name: store.name,
    tagline: store.tagline,
    about: store.about,
    kind: store.kind,
    colorPrimary: store.colorPrimary,
    colorAccent: store.colorAccent,
    colorBackground: store.colorBackground,
    fontPairing: store.fontPairing,
    logoUrl: store.logoUrl ?? "",
    contactEmail: store.contactEmail ?? "",
    whatsapp: store.whatsapp ?? "",
    instagram: store.instagram ?? "",
    facebook: store.facebook ?? "",
    delivery: centsToInput(store.deliveryCents),
    payfastMerchantId: store.payfastMerchantId ?? "",
    payfastMerchantKey: store.payfastMerchantKey ?? "",
    usePlatformSandbox: store.usePlatformSandbox,
    hasPassphrase: Boolean(store.payfastPassphrase),
  };
}

/** Shown when the store's saved PayFast passphrase can't be opened, so its
 *  checkout is closed. Wording approved by Tshepo on 17 Dec. */
export const CHECKOUT_CLOSED_UNREADABLE =
  "Checkout is closed: your saved PayFast passphrase can't be read. Enter it again.";

/** Plain words for which PayFast account the store's checkout pays into. */
export function payoutSummary(store: Store): { source: PaySource; text: string } {
  const { source, unreadable } = storeMerchant(store);
  if (source === "own") {
    return { source, text: unreadable ? CHECKOUT_CLOSED_UNREADABLE : "Checkout pays into your own PayFast account." };
  }
  if (source === "kgosi_sandbox") {
    return {
      source,
      text: "This is a test site: checkout uses Kgosi's PayFast test account, so no real money moves. Add your own PayFast details before you go live.",
    };
  }
  return { source, text: "Checkout is not set up yet. Add your PayFast merchant ID and key so shoppers can pay you." };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FB_HOSTS = /(^|\.)facebook\.com$/i;

function optional(v: string): string | null {
  return v === "" ? null : v;
}

export type SettingsResult = { ok: true } | ({ ok: false } & FormState);

export function parseSettings(raw: Raw, sandbox: boolean, storeId: string) {
  const errors: Record<string, string> = {};
  const name = str(raw, "name");
  if (!name) errors.name = "Give your store a name.";
  else if (name.length > 80) errors.name = "Keep the name under 80 characters.";

  const tagline = str(raw, "tagline");
  if (tagline.length > 140) errors.tagline = "Keep the tagline under 140 characters.";
  const about = str(raw, "about");
  if (about.length > 2000) errors.about = "Keep this under 2,000 characters.";

  const kind = str(raw, "kind");
  if (!(STORE_KINDS as readonly string[]).includes(kind) && !(SELL_KINDS as readonly string[]).includes(kind)) errors.kind = "Pick what your store sells.";

  const colours = {
    colorPrimary: str(raw, "colorPrimary"),
    colorAccent: str(raw, "colorAccent"),
    colorBackground: str(raw, "colorBackground"),
  };
  for (const [k, v] of Object.entries(colours)) {
    if (!HEX_RE.test(v)) errors[k] = "Use a colour like #1F4D3A.";
  }

  const fontPairing = str(raw, "fontPairing");
  if (!FONT_PAIRINGS.some((f) => f.id === fontPairing)) errors.fontPairing = "Pick a font pairing.";

  const logoUrl = str(raw, "logoUrl");
  // A logo chosen on Settings, Look is served from this site: only this
  // store's own path is kept, never another store's.
  if (logoUrl && !isOwnLogoPath(storeId, logoUrl)) {
    const p = httpsProblem(logoUrl);
    if (p) errors.logoUrl = p;
  }

  const contactEmail = str(raw, "contactEmail").toLowerCase();
  if (contactEmail && (contactEmail.length > 200 || !EMAIL_RE.test(contactEmail))) {
    errors.contactEmail = "Enter an email address like hello@example.com.";
  }

  const whatsapp = str(raw, "whatsapp");
  if (whatsapp && !/^[0-9+ ]{1,20}$/.test(whatsapp)) {
    errors.whatsapp = "Use numbers, + and spaces only (up to 20).";
  }

  const instagram = str(raw, "instagram").replace(/^@/, "");
  if (instagram && !/^[A-Za-z0-9._]{1,30}$/.test(instagram)) {
    errors.instagram = "Use your handle only, like my.store (letters, numbers, dots, underscores).";
  }

  const facebook = str(raw, "facebook");
  if (facebook) {
    const p = httpsProblem(facebook);
    if (p) errors.facebook = p;
    else if (!FB_HOSTS.test(new URL(facebook).hostname)) errors.facebook = "Use your page's facebook.com address.";
  }

  const deliveryText = str(raw, "delivery") || "0";
  const deliveryCents = parseRandToCents(deliveryText);
  if (deliveryCents === null) errors.delivery = "Enter the fee in rand, like 80 or 99.50.";
  else if (deliveryCents > MAX_DELIVERY_CENTS) errors.delivery = "That delivery fee is too high.";

  const merchantId = str(raw, "payfastMerchantId");
  if (merchantId && !/^\d{1,20}$/.test(merchantId)) errors.payfastMerchantId = "The merchant ID is digits only (up to 20).";
  const merchantKey = str(raw, "payfastMerchantKey");
  if (merchantKey && !/^[A-Za-z0-9]{1,40}$/.test(merchantKey)) {
    errors.payfastMerchantKey = "The merchant key is letters and numbers only (up to 40).";
  }
  if (!errors.payfastMerchantId && !errors.payfastMerchantKey && Boolean(merchantId) !== Boolean(merchantKey)) {
    errors[merchantId ? "payfastMerchantKey" : "payfastMerchantId"] = "Add both the merchant ID and the merchant key, or neither.";
  }

  // The passphrase is not trimmed beyond the edges: PayFast compares it exactly.
  const passRaw = typeof raw.payfastPassphrase === "string" ? raw.payfastPassphrase : "";
  const passphrase = passRaw.trim();
  const clearPassphrase = checked(raw, "clearPassphrase");
  if (passphrase && (passphrase.length > 100 || /[\u0000-\u001f\u007f]/.test(passphrase))) {
    errors.payfastPassphrase = "The passphrase must be up to 100 characters with no line breaks.";
  }

  if (Object.keys(errors).length > 0) return { ok: false as const, errors };

  const data: Prisma.StoreUpdateInput = {
    name,
    tagline,
    about,
    kind,
    ...colours,
    fontPairing,
    logoUrl: optional(logoUrl),
    contactEmail: optional(contactEmail),
    whatsapp: optional(whatsapp),
    instagram: optional(instagram),
    facebook: optional(facebook),
    deliveryCents: deliveryCents!,
    payfastMerchantId: optional(merchantId),
    payfastMerchantKey: optional(merchantKey),
    // Only a test site may use Kgosi's sandbox account; anywhere else it is off.
    usePlatformSandbox: sandbox ? checked(raw, "usePlatformSandbox") : false,
  };
  if (clearPassphrase) data.payfastPassphrase = null;
  else if (passphrase) data.payfastPassphrase = encryptSecret(passphrase);
  // Blank and not cleared: keep whatever is saved (field left out of the update).
  return { ok: true as const, data };
}

export async function updateSettings(store: Pick<Store, "id">, raw: Raw): Promise<SettingsResult> {
  const values = echo(raw, ["payfastPassphrase"]);
  const parsed = parseSettings(raw, payfastMode() === "sandbox", store.id);
  if (!parsed.ok) return { ok: false, errors: parsed.errors, values, message: "Please fix the marked fields." };
  await prisma.store.update({ where: { id: store.id }, data: parsed.data });
  return { ok: true };
}
