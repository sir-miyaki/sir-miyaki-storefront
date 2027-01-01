// Where a store's shopper-account pages live (step 7, canvas 2 GR-signup,
// GR-signup-done, GR-signin, GR-signedout, GR-forgot, GR-forgot-sent,
// GR-reset and GR-reset-done). Pure, so client components can import it.
//
//   /<store>/account              the account page (GR-account, next helper)
//   /<store>/account/signin       GR-signin
//   /<store>/account/signup       GR-signup
//   /<store>/account/welcome      GR-signup-done
//   /<store>/account/signed-out   GR-signedout
//   /<store>/account/forgot       GR-forgot, then GR-forgot-sent in place
//   /<store>/account/confirm      the EM-shop-confirm link (?token=…)
//   /<store>/account/reset        GR-reset (?token=… from EM-shop-reset)
//   /<store>/account/reset/done   GR-reset-done

export const accountPath = (slug: string) => `/${slug}/account`;
export const signupPath = (slug: string) => `/${slug}/account/signup`;
export const welcomePath = (slug: string) => `/${slug}/account/welcome`;
export const signedOutPath = (slug: string) => `/${slug}/account/signed-out`;
export const forgotPath = (slug: string) => `/${slug}/account/forgot`;
export const resetDonePath = (slug: string) => `/${slug}/account/reset/done`;
/** EM-shop-confirm's link (approved 29 Dec): confirms, signs in, then GR-signup-done. */
export const confirmPath = (slug: string, token: string) => `/${slug}/account/confirm?token=${encodeURIComponent(token)}`;
export const resetPath = (slug: string, token: string) => `/${slug}/account/reset?token=${encodeURIComponent(token)}`;

/** GR-signin, with the same-store page to go back to after signing in. */
export function signinPath(slug: string, next?: string | null): string {
  const back = safeNext(slug, next);
  return back ? `/${slug}/account/signin?next=${encodeURIComponent(back)}` : `/${slug}/account/signin`;
}

/** Longest `next` address kept. */
const MAX_NEXT = 300;

/**
 * A page to return to after signing in: only a path inside this same store
 * (`/<slug>` or `/<slug>/…`), never another store, another site ("//host",
 * "/\host", "https:…"), a scheme, a control character or a dot segment.
 * Anything else is null, and the caller goes to the account page.
 */
export function safeNext(slug: string, raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_NEXT) return null;
  // Letters, digits and the URL-safe marks only: no backslash, no control
  // characters, no spaces, no "%" (so nothing decodes into any of those).
  if (!/^[A-Za-z0-9/_\-.?=&]+$/.test(raw)) return null;
  const base = `/${slug}`;
  if (raw !== base && !raw.startsWith(`${base}/`) && !raw.startsWith(`${base}?`)) return null;
  if (raw.includes("//") || /(^|\/)\.\.?(\/|$|\?)/.test(raw)) return null;
  return raw;
}

// The account pages of step 7's second helper (canvas 2 GR-account,
// GR-details, GR-password, GR-emails, GR-delete, GR-addresses, GR-address-new).
//   /<store>/account/details          GR-details (?saved=1: GR-details-saved)
//   /<store>/account/password         GR-password (then GR-reset-done)
//   /<store>/account/emails           GR-emails
//   /<store>/account/delete           GR-delete, GR-deleted in place
//   /<store>/account/addresses        GR-addresses (?added=<id>: GR-address-saved)
//   /<store>/account/addresses/new    GR-address-new
export const detailsPath = (slug: string) => `/${slug}/account/details`;
export const detailsSavedPath = (slug: string) => `/${slug}/account/details?saved=1`;
export const passwordPath = (slug: string) => `/${slug}/account/password`;
export const emailsPath = (slug: string) => `/${slug}/account/emails`;
export const deletePath = (slug: string) => `/${slug}/account/delete`;
export const addressesPath = (slug: string) => `/${slug}/account/addresses`;
export const addressNewPath = (slug: string) => `/${slug}/account/addresses/new`;
export const addressSavedPath = (slug: string, id: string) => `/${slug}/account/addresses?added=${encodeURIComponent(id)}`;

// Step 13: GR-review-write and GR-review-sent, for one product of one order.
//   /<store>/account/orders/<ref>/review/<product>        GR-review-write
//   /<store>/account/orders/<ref>/review/<product>/sent   GR-review-sent
export const reviewPath = (slug: string, reference: string, product: string) => `/${slug}/account/orders/${encodeURIComponent(reference)}/review/${encodeURIComponent(product)}`;
export const reviewSentPath = (slug: string, reference: string, product: string) => `${reviewPath(slug, reference, product)}/sent`;
/** GR-returns, GR-return-new (?order=) and GR-return-sent (?order=), step 12. */
export const returnsPath = (slug: string) => `/${slug}/account/returns`;
export const returnNewPath = (slug: string, reference: string) => `/${slug}/account/returns/new?order=${encodeURIComponent(reference)}`;
export const returnSentPath = (slug: string, reference: string) => `/${slug}/account/returns/sent?order=${encodeURIComponent(reference)}`;
