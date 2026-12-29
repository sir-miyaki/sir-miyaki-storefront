// Emails a store sends to its shoppers. Pure: builds the email, sends nothing.
import { renderEmail, type RenderedEmail } from "@/lib/email/frame";
import { inSentenceName } from "@/lib/email/words";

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
