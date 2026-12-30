// GR-cookies: the shopper's cookie choice. "all" (Accept all) lets the store
// count visits; "essential" (Only what's needed) keeps only the cookies the
// bag and sign-in need, so nothing non-essential runs. The choice is kept in
// one first-party cookie for a year; no answer yet counts as "essential", so
// nothing is counted before the shopper says OK. Pure and client-safe.
export const CONSENT_COOKIE = "kgosi_cookies";
export const CONSENT_MAX_AGE = 365 * 86_400;
export type Consent = "all" | "essential";

/** The stored choice, or null when the shopper hasn't answered. */
export function readConsent(value: string | undefined | null): Consent | null {
  return value === "all" || value === "essential" ? value : null;
}

/** Whether visits may be counted: only after Accept all. */
export function mayCountVisits(value: string | undefined | null): boolean {
  return readConsent(value) === "all";
}

/** The Set-Cookie text the banner writes (no secret in it; SameSite=Lax). */
export function consentCookie(choice: Consent, secure: boolean): string {
  return `${CONSENT_COOKIE}=${choice}; Path=/; Max-Age=${CONSENT_MAX_AGE}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/** The address fragment GR-data's "Cookie settings" opens the banner with. */
export const COOKIE_SETTINGS_HASH = "#cookie-settings";

/** The choice's value from a request's Cookie header. */
export function consentFrom(cookieHeader: string | null | undefined): string | null {
  for (const part of (cookieHeader ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === CONSENT_COOKIE) return v.join("=");
  }
  return null;
}
