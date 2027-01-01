// The Kgosi CRM's front gate, run by middleware.ts before any CRM page renders.
// Anyone who isn't Kgosi staff is sent to the site's own not-found page
// (Next's /_not-found route): status 404, inside the root layout, and with no
// trace of the CRM, not even its title or loading outline. A notFound() thrown
// from app/crm/layout.tsx can't give that: Next answers it with its bare error
// document, which still carries the CRM tree in its flight data. Each CRM page
// and action still checks for itself.
import { adminClaimOpen, viewerFromHeaders } from "@/lib/platform";

/** Better Auth's session cookie (cookiePrefix "kgosi" in lib/kgosi-auth.ts),
 *  plain and with the __Secure- prefix it takes over https. */
export const SESSION_COOKIES = ["kgosi.session_token", "__Secure-kgosi.session_token"] as const;

/** Where non-staff are sent: Next's own route for the root not-found page. */
export const NOT_FOUND_PATH = "/_not-found";

export function isCrmPath(path: string): boolean {
  return path === "/crm" || path.startsWith("/crm/");
}

/** A cookie only says someone may be signed in; it never proves who. */
export function hasSessionCookie(names: readonly string[]): boolean {
  return names.some((n) => (SESSION_COOKIES as readonly string[]).includes(n));
}

/** Kgosi staff, or (on the test site, while nobody holds the Kgosi admin role)
 *  a person allowed the one-time claim on /crm. Checked from the session row. */
export async function crmAllowed(requestHeaders: Headers, cookieNames: readonly string[]): Promise<boolean> {
  if (!hasSessionCookie(cookieNames)) return false;
  const viewer = await viewerFromHeaders(requestHeaders).catch(() => null);
  if (!viewer) return false;
  if (viewer.role === "kgosi_admin") return true;
  return adminClaimOpen(viewer.email).catch(() => false);
}
