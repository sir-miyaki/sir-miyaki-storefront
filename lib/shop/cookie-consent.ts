// GR-cookies: the shopper's cookie choice on a Grocery store. "all" (Accept
// all) lets the store count visits; "essential" (Only what's needed) keeps only
// the cookies the bag and sign-in need, so nothing non-essential runs. There is
// one consent for the whole site: the box saves its answer in the same
// kgosi-count-visits cookie the site's own banner writes (lib/visit-consent.ts),
// so an answer given in either is the answer everywhere, and no answer yet
// counts nothing. Pure and client-safe.
import { storedVisitConsent } from "@/lib/visit-consent";

export type Consent = "all" | "essential";

/** The stored choice from the browser's cookie text, or null when the shopper hasn't answered. */
export function readConsent(cookieText: string | undefined | null): Consent | null {
  const ok = storedVisitConsent(cookieText ?? "");
  return ok === null ? null : ok ? "all" : "essential";
}

/** The address fragment GR-data's "Cookie settings" opens the banner with. */
export const COOKIE_SETTINGS_HASH = "#cookie-settings";
