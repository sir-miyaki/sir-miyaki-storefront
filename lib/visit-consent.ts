// Whether a visitor said OK to visits being counted (step 14; GR-cookies:
// "With your OK, we also count visits so we can see which pages people
// like."). The cookie banner (app/_components/CookieBanner.tsx) writes this
// small cookie when the visitor picks Analytics, and "0" when they don't; the
// server counts a visit or a product view only when it reads "1". It holds the
// choice and nothing else. Client-safe: no server code here.
export const VISIT_CONSENT_COOKIE = "kgosi-count-visits";
const YEAR_SECONDS = 365 * 24 * 3600;

/** The Set-Cookie text the banner writes for a choice (document.cookie). */
export function consentCookie(ok: boolean, secure: boolean): string {
  return `${VISIT_CONSENT_COOKIE}=${ok ? "1" : "0"}; Path=/; Max-Age=${YEAR_SECONDS}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/** Whether a request's Cookie header carries the OK. */
export function countingAllowed(cookieHeader: string | null | undefined): boolean {
  if (!cookieHeader) return false;
  return cookieHeader.split(";").some((part) => part.trim() === `${VISIT_CONSENT_COOKIE}=1`);
}

/** Where the banner tells the server to count the page it was opened on. */
export const VISIT_PING_PATH = "/api/visits";
