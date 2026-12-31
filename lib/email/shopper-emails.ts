// Emails a store sends to its shoppers. Pure: builds the email, sends nothing.
import { renderEmail, type RenderedEmail } from "@/lib/email/frame";
import { inSentenceName } from "@/lib/email/words";
import { dayAt } from "@/lib/email/account-emails";

/** EM-back-in-stock (approved 20 Dec): the one email a shopper asked for when
 *  a sold-out product is back. Words as drawn. */
export function backInStockEmail(p: { storeName: string; productName: string; price: string; url: string }, site: string): RenderedEmail {
  const thing = inSentenceName(p.productName);
  return renderEmail({
    subject: `${p.productName} are back`,
    brand: { kind: "store", name: p.storeName },
    kicker: "Back in stock",
    heading: `${p.productName} are back.`,
    parts: [
      { type: "paragraph", text: `You asked us to tell you when ${thing} were back at ${p.storeName}. They are, at ${p.price}.` },
      { type: "button", label: `See ${thing}`, href: p.url },
      { type: "paragraph", text: `This is the one email you asked for. We won’t email you about ${thing} again unless you ask.`, size: 14 },
    ],
    footer: `You get this email because you asked ${p.storeName} to tell you when this was back. Store runs on Kgosi.`,
    siteUrl: site,
  });
}

const ACCOUNT_KICKER = "Your account";
const accountFooter = (store: string) => `You get this email because you made an account with ${store}. This account only works in this store. Store runs on Kgosi.`;

/** EM-welcome (canvas 2, approved): a shopper's account was made. Words as drawn. */
export function welcomeEmail(p: { storeName: string; firstName: string; email: string; shopUrl: string }, site: string): RenderedEmail {
  return renderEmail({
    subject: `Welcome to ${p.storeName}`,
    brand: { kind: "store", name: p.storeName },
    kicker: ACCOUNT_KICKER,
    heading: `Welcome, ${p.firstName}. Your account is ready.`,
    parts: [
      { type: "paragraph", text: `You made an account with ${p.storeName} using ${p.email}. Sign in with this email and your password to see your orders, track them and use your saved addresses.` },
      { type: "button", label: "Start shopping", href: p.shopUrl },
      { type: "paragraph", text: "Didn’t make this account? Reply to this email and the store will close it.", size: 14 },
    ],
    footer: accountFooter(p.storeName),
    siteUrl: site,
  });
}

/** EM-shop-reset (design file 3, approved 28 Dec): the shopper's reset link.
 *  `resetUrl` carries the one-time token; nothing else in it is secret. */
export function shopResetEmail(p: { storeName: string; email: string; resetUrl: string }, site: string): RenderedEmail {
  return renderEmail({
    subject: `Reset your password for ${p.storeName}`,
    brand: { kind: "store", name: p.storeName },
    kicker: ACCOUNT_KICKER,
    heading: "Set a new password",
    parts: [
      { type: "paragraph", text: `Someone asked to reset the password for ${p.email} at ${p.storeName}. If it was you, set a new one below. The link works for 30 minutes and only once.` },
      { type: "button", label: "Set a new password", href: p.resetUrl },
      { type: "paragraph", text: "Didn’t ask for this? Ignore this email. Your password stays the same.", size: 14 },
    ],
    footer: accountFooter(p.storeName),
    siteUrl: site,
  });
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "20 December" in South Africa's time (UTC+2 all year). */
function sastDay(d: Date): string {
  const t = new Date(d.getTime() + 2 * 3_600_000);
  return `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`;
}

/** EM-shop-password (design file 3, approved 28 Dec): after GR-password.
 *  `forgotUrl` is the store's own GR-forgot page; nothing in it is secret. */
export function shopPasswordEmail(p: { storeName: string; firstName: string; at: Date; forgotUrl: string }, site: string): RenderedEmail {
  return renderEmail({
    subject: `Your ${p.storeName} password was changed`,
    brand: { kind: "store", name: p.storeName },
    kicker: ACCOUNT_KICKER,
    heading: `Your password was changed, ${p.firstName}.`,
    parts: [
      { type: "paragraph", text: `The password for your ${p.storeName} account was changed on ${dayAt(p.at)}. Other phones and computers signed in to this account were signed out.` },
      { type: "paragraph", text: "Wasn’t you? Set a new password now.", size: 14 },
      { type: "button", label: "Set a new password", href: p.forgotUrl },
    ],
    footer: accountFooter(p.storeName),
    siteUrl: site,
  });
}

/** EM-shop-confirm (new, approved in principle 29 Dec; built in the style of
 *  EM-shop-reset): the link that finishes a sign-up. `confirmUrl` carries the
 *  one-time token. */
export function shopConfirmEmail(p: { storeName: string; email: string; confirmUrl: string }, site: string): RenderedEmail {
  return renderEmail({
    subject: `Finish setting up your account at ${p.storeName}`,
    brand: { kind: "store", name: p.storeName },
    kicker: ACCOUNT_KICKER,
    heading: "Finish setting up your account",
    parts: [
      { type: "paragraph", text: `Someone made an account for ${p.email} at ${p.storeName}. If it was you, confirm your email below. The link works for 24 hours and only once.` },
      { type: "button", label: "Confirm my email", href: p.confirmUrl },
      { type: "paragraph", text: "Didn’t make this account? Ignore this email. Nothing is set up without it.", size: 14 },
    ],
    footer: accountFooter(p.storeName),
    siteUrl: site,
  });
}

/** EM-shop-email-changed (new, approved in principle 29 Dec; built in the
 *  style of EM-shop-password): goes to the OLD address after GR-details
 *  changes the email. `forgotUrl` is the store's own GR-forgot page. */
export function shopEmailChangedEmail(p: { storeName: string; firstName: string; newEmail: string; forgotUrl: string }, site: string): RenderedEmail {
  return renderEmail({
    subject: `Your email at ${p.storeName} was changed`,
    brand: { kind: "store", name: p.storeName },
    kicker: ACCOUNT_KICKER,
    heading: `Your email was changed, ${p.firstName}.`,
    parts: [
      { type: "paragraph", text: `The email on your ${p.storeName} account was changed to ${p.newEmail}. If this wasn't you, reset your password and contact the store.` },
      { type: "button", label: "Reset password", href: p.forgotUrl },
    ],
    footer: accountFooter(p.storeName),
    siteUrl: site,
  });
}

/** EM-shop-deleted (design file 3, approved 28 Dec): after GR-delete. */
export function shopDeletedEmail(p: { storeName: string; firstName: string; email: string; at: Date }, site: string): RenderedEmail {
  return renderEmail({
    subject: `Your ${p.storeName} account is closed`,
    brand: { kind: "store", name: p.storeName },
    kicker: ACCOUNT_KICKER,
    heading: `Your account is closed, ${p.firstName}.`,
    parts: [
      { type: "paragraph", text: `You closed your ${p.storeName} account on ${sastDay(p.at)}. You can’t sign in with ${p.email} any more.` },
      { type: "paragraph", text: `Thank you for shopping with ${p.storeName}. You can still shop here as a guest, or make a new account any time.` },
    ],
    footer: `You get this email because you closed your account with ${p.storeName}. Store runs on Kgosi.`,
    siteUrl: site,
  });
}

/** EM-shop-registered (new, approved in principle 29 Dec; built in the style
 *  of EM-shop-reset): sign-up with an email that already has an account here.
 *  Both links are this store's own pages; nothing in them is secret. */
export function shopRegisteredEmail(p: { storeName: string; email: string; signinUrl: string; resetUrl: string }, site: string): RenderedEmail {
  return renderEmail({
    subject: `You already have an account at ${p.storeName}`,
    brand: { kind: "store", name: p.storeName },
    kicker: ACCOUNT_KICKER,
    heading: "You already have an account",
    parts: [
      { type: "paragraph", text: `Someone tried to make an account for ${p.email} at ${p.storeName}. This email already has one here, so nothing changed. Sign in, or reset your password if you’ve forgotten it.` },
      { type: "button", label: "Sign in", href: p.signinUrl },
      { type: "button", label: "Reset password", href: p.resetUrl },
      { type: "paragraph", text: "Didn’t try this? Ignore this email. Your account stays the same.", size: 14 },
    ],
    footer: accountFooter(p.storeName),
    siteUrl: site,
  });
}

/** EM-payment-failed (design file 3, approved 28 Dec): a Grocery shopper's
 *  PayFast payment failed and they left without trying again. Words as drawn;
 *  a discount line shows only when the order has one (undrawn). */
export function paymentFailedEmail(
  p: {
    storeName: string;
    firstName: string;
    reference: string;
    subtotal: string;
    delivery: string;
    discount: { code: string; amount: string } | null;
    total: string;
    payUrl: string;
  },
  site: string,
): RenderedEmail {
  const rows = [
    { label: "Subtotal", value: p.subtotal },
    ...(p.discount ? [{ label: `Discount · ${p.discount.code}`, value: `−${p.discount.amount}` }] : []),
    { label: "Delivery", value: p.delivery },
    { label: "Total", value: p.total },
  ];
  const name = p.firstName.trim();
  return renderEmail({
    subject: `Your payment for order ${p.reference} didn’t go through`,
    brand: { kind: "store", name: p.storeName },
    kicker: `Order ${p.reference} · Not paid`,
    heading: name ? `Your payment didn’t go through, ${name}.` : "Your payment didn’t go through.",
    parts: [
      { type: "paragraph", text: "PayFast couldn’t take the payment, so no money left your account and your order isn’t placed. Your bag is saved." },
      { type: "rows", rows },
      { type: "button", label: "Try again on PayFast", href: p.payUrl },
    ],
    footer: `Questions about your order? Reply to this email and it goes to ${p.storeName}. You get this email because you bought from this store. Store runs on Kgosi.`,
    siteUrl: site,
  });
}

/** EM-data-copy (design file 3, approved 28 Dec): the shopper's copy of the
 *  POPIA request they sent (GR-data). Words as drawn. */
export function dataCopyEmail(p: { storeName: string; reference: string; asked: string; at: Date }, site: string): RenderedEmail {
  return renderEmail({
    subject: `Your POPIA request ${p.reference}`,
    brand: { kind: "store", name: p.storeName },
    kicker: `Your data · ${p.reference}`,
    heading: "We’ve got your request.",
    parts: [
      { type: "paragraph", size: 15, text: `You asked ${p.storeName} ${p.asked} you, on ${dayMonthSast(p.at)}.` },
      { type: "paragraph", size: 15, text: `${p.storeName} replies by email once it has checked that the request is yours.` },
    ],
    footer: `You get this email because you sent a POPIA request to ${p.storeName}. Store runs on Kgosi.`,
    siteUrl: site,
  });
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "18 December", in South African time. */
export function dayMonthSast(d: Date): string {
  const t = new Date(d.getTime() + 2 * 3_600_000);
  return `${t.getUTCDate()} ${MONTH_NAMES[t.getUTCMonth()]}`;
}
