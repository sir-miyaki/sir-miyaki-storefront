// Build step 4's emails to a store owner (designs EM-owner-reset,
// EM-owner-password, EM-2fa-on, EM-2fa-off, EM-new-signin, EM-payfast-linked
// and EM-paystack-linked, approved 28 Dec 2026), in the approved frame
// (lib/email/frame.ts) with only the words new. Pure: the builders take plain
// data, so the tests check each word. Queueing is in lib/email/owner-queue.ts.
//
// No email ever carries a password, a key, a secret or a code: Paystack's
// public key shows only its last three characters, and the reset link is
// Better Auth's own (its token, its expiry).
import { renderEmail, type EmailPart, type RenderedEmail } from "@/lib/email/frame";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** South Africa is UTC+2 all year. */
const SAST_MS = 2 * 3_600_000;
const two = (n: number) => String(n).padStart(2, "0");

function sast(d: Date) {
  const t = new Date(d.getTime() + SAST_MS);
  return { day: t.getUTCDate(), month: MONTHS[t.getUTCMonth()], year: t.getUTCFullYear(), time: `${two(t.getUTCHours())}:${two(t.getUTCMinutes())}` };
}

/** "28 December at 14:05" (the account emails). */
export function dayAt(d: Date): string {
  const s = sast(d);
  return `${s.day} ${s.month} at ${s.time}`;
}

/** "17 December 2026 at 10:20" (the payments emails). */
export function dayYearAt(d: Date): string {
  const s = sast(d);
  return `${s.day} ${s.month} ${s.year} at ${s.time}`;
}

/** The first word of a name, for "…, Amahle." */
export function firstName(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] ?? "";
}

/** "Two-step sign-in is on, Amahle." or, with no name, "Two-step sign-in is on." */
function greet(line: string, name: string): string {
  const first = firstName(name);
  return first ? `${line}, ${first}.` : `${line}.`;
}

const ACCOUNT_KICKER = "Your Kgosi account";
const ACCOUNT_FOOTER = "Kgosi will never ask for your password by email or WhatsApp. You get this email because you have a store on Kgosi.";
const PAYMENTS_FOOTER = "You keep 100% of your sales. You get this email because you have a store on Kgosi.";
const NOT_YOU_PAYMENTS = "Didn’t link it? Someone may be trying to take your sales. Change your password, then check Payments in Settings straight away.";

const trim = (url: string) => url.replace(/\/+$/, "");
export const securityPath = (slug: string) => `/dashboard/${slug}/settings/security`;
/** KW-forgot, the owner's forgot-password form. */
export const FORGOT_PATH = "/signin/forgot";
/** KW-reset-expired (approved 29 Dec): a reset link that has expired or was used. */
export const EXPIRED_PATH = "/signin/reset/expired";
/** KW-reset: where Better Auth's reset link lands, with ?token=. */
export const RESET_PATH = "/signin/reset";
export const paymentsPath = (slug: string) => `/dashboard/${slug}/settings/payments`;

function account(siteUrl: string, subject: string, heading: string, parts: EmailPart[]): RenderedEmail {
  return renderEmail({ subject, brand: { kind: "kgosi" }, kicker: ACCOUNT_KICKER, heading, parts, footer: ACCOUNT_FOOTER, siteUrl });
}

/** EM-owner-reset. `resetUrl` is Better Auth's own link (token and expiry). */
export function ownerResetEmail(o: { email: string; resetUrl: string; siteUrl: string }): RenderedEmail {
  return account(o.siteUrl, "Reset your Kgosi password", "Set a new password", [
    { type: "paragraph", size: 15, text: `Someone asked to reset the password for ${o.email}. If it was you, set a new one below. The link works for 30 minutes and only once.` },
    { type: "button", label: "Set a new password", href: o.resetUrl },
    { type: "paragraph", size: 14, text: "Didn’t ask for this? Ignore this email. Your password stays the same, and nobody can use this link without opening your email." },
  ]);
}

/** EM-owner-password. */
export function ownerPasswordEmail(o: { name: string; email: string; at: Date; device: string; slug: string; siteUrl: string }): RenderedEmail {
  return account(o.siteUrl, "Your Kgosi password was changed", greet("Your password was changed", o.name), [
    { type: "paragraph", size: 15, text: `The password for ${o.email} was changed on ${dayAt(o.at)}. Other phones and computers signed in to your store were signed out.` },
    { type: "detail", label: "Changed from", value: o.device },
    { type: "paragraph", size: 14, text: "Wasn’t you? Set a new password now, then check where you’re signed in." },
    // Approved 28 Dec: this button opens KW-forgot.
    { type: "button", label: "Set a new password", href: `${trim(o.siteUrl)}${FORGOT_PATH}` },
  ]);
}

/** EM-2fa-on. */
export function twoStepOnEmail(o: { name: string; email: string; at: Date; slug: string; siteUrl: string }): RenderedEmail {
  return account(o.siteUrl, "Two-step sign-in is on for your Kgosi account", greet("Two-step sign-in is on", o.name), [
    { type: "paragraph", size: 15, text: `You turned on two-step sign-in for ${o.email} on ${dayAt(o.at)}. Each new sign-in now asks for a code from your authenticator app.` },
    { type: "paragraph", size: 15, text: "Keep your backup codes somewhere safe. Each one works once, if your phone isn’t with you." },
    { type: "button", label: "See your security settings", href: `${trim(o.siteUrl)}${securityPath(o.slug)}` },
    { type: "paragraph", size: 14, text: "Wasn’t you? Change your password now." },
  ]);
}

/** EM-2fa-off. */
export function twoStepOffEmail(o: { name: string; email: string; at: Date; slug: string; siteUrl: string }): RenderedEmail {
  return account(o.siteUrl, "Two-step sign-in is off for your Kgosi account", greet("Two-step sign-in is off", o.name), [
    { type: "paragraph", size: 15, text: `You turned off two-step sign-in for ${o.email} on ${dayAt(o.at)}. Signing in now needs only your password, and your backup codes stopped working.` },
    { type: "paragraph", size: 15, text: "We suggest turning it back on to keep your store safe." },
    { type: "button", label: "Turn it back on", href: `${trim(o.siteUrl)}${securityPath(o.slug)}` },
    { type: "paragraph", size: 14, text: "Wasn’t you? Change your password now and turn two-step sign-in back on." },
  ]);
}

/** EM-new-signin. */
export function newSigninEmail(o: { name: string; email: string; at: Date; device: string; slug: string; siteUrl: string }): RenderedEmail {
  return account(o.siteUrl, "New sign-in to your Kgosi store", greet("A new sign-in to your store", o.name), [
    { type: "paragraph", size: 15, text: `Someone signed in to Kgosi as ${o.email} on a phone or computer that hasn’t signed in before.` },
    { type: "detail", label: "Signed in on", value: `${o.device}, ${dayAt(o.at)}` },
    { type: "paragraph", size: 15, text: "If it was you, you don’t need to do anything." },
    { type: "paragraph", size: 14, text: "Wasn’t you? Sign that device out, then change your password." },
    { type: "button", label: "See where you’re signed in", href: `${trim(o.siteUrl)}${securityPath(o.slug)}` },
  ]);
}

/** EM-payfast-linked. */
export function payfastLinkedEmail(o: { name: string; storeName: string; merchantId: string; at: Date; slug: string; siteUrl: string }): RenderedEmail {
  return renderEmail({
    subject: `PayFast is linked to ${o.storeName}`,
    brand: { kind: "kgosi" },
    kicker: `${o.storeName} · Payments`,
    heading: greet("PayFast is linked", o.name),
    parts: [
      { type: "paragraph", size: 15, text: "Shoppers can now pay you by card on PayFast’s page. You keep all of it." },
      { type: "detail", label: "PayFast merchant ID", value: `${o.merchantId}, linked on ${dayYearAt(o.at)}` },
      { type: "button", label: "See your payment settings", href: `${trim(o.siteUrl)}${paymentsPath(o.slug)}` },
      { type: "paragraph", size: 14, text: NOT_YOU_PAYMENTS },
    ],
    footer: PAYMENTS_FOOTER,
    siteUrl: o.siteUrl,
  });
}

/** EM-paystack-linked. Only the public key's last three characters show. */
export function paystackLinkedEmail(o: { name: string; storeName: string; publicKey: string; at: Date; slug: string; siteUrl: string }): RenderedEmail {
  const mode = o.publicKey.startsWith("pk_live_") ? "live" : "test";
  return renderEmail({
    subject: `Paystack is linked to ${o.storeName}`,
    brand: { kind: "kgosi" },
    kicker: `${o.storeName} · Payments`,
    heading: greet("Paystack is linked", o.name),
    parts: [
      { type: "paragraph", size: 15, text: "Shoppers can now pay you on Paystack’s page. You keep all of it." },
      { type: "detail", label: `Paystack, ${mode} mode`, value: `Public key ending ${o.publicKey.slice(-3)}, linked on ${dayYearAt(o.at)}` },
      { type: "button", label: "See your payment settings", href: `${trim(o.siteUrl)}${paymentsPath(o.slug)}` },
      { type: "paragraph", size: 14, text: NOT_YOU_PAYMENTS },
    ],
    footer: PAYMENTS_FOOTER,
    siteUrl: o.siteUrl,
  });
}
