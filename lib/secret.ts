// The server secret (AUTH_SECRET) signs Kgosi sessions. Stored PayFast
// passphrases use their own key (DATA_ENCRYPTION_KEY) once it is set; until
// then they stay sealed with AUTH_SECRET. AUTH_SECRET must come from the
// environment in production: there is no built-in fallback there, so a
// missing secret fails closed.

const DEV_ONLY_SECRET = "kgosi-dev-and-test-only-secret-never-used-in-production";

export function authSecret(): string {
  const value = (process.env.AUTH_SECRET ?? "").trim();
  if (value.length >= 32) return value;
  // `next build` loads route modules to collect page data, without secrets.
  // That build-time copy never serves a request, so it may use a placeholder;
  // the running server has no NEXT_PHASE and still fails closed below.
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return "kgosi-build-phase-placeholder-not-used-at-runtime";
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET is missing or shorter than 32 characters.");
  }
  return DEV_ONLY_SECRET;
}

/** The site's public address, e.g. https://staging.kgosi.shop. */
export function publicUrl(): string {
  const explicit = (process.env.BETTER_AUTH_URL ?? "").trim().replace(/\/+$/, "");
  if (explicit) return explicit;
  const domain = (process.env.DOMAIN ?? "").trim();
  if (domain) return `https://${domain}`;
  return "http://localhost:3000";
}

/** The site answers on its own name and on www, so sign-in accepts both. */
export function trustedOrigins(url: string): string[] {
  const origins = [url];
  try {
    const u = new URL(url);
    const host = u.hostname.startsWith("www.") ? u.hostname.slice(4) : `www.${u.hostname}`;
    if (!["localhost", "127.0.0.1"].includes(u.hostname)) origins.push(`${u.protocol}//${host}${u.port ? `:${u.port}` : ""}`);
  } catch {
    // publicUrl() always gives a full URL; keep the one origin if not.
  }
  return origins;
}

/**
 * The key that encrypts stored PayFast passphrases (DATA_ENCRYPTION_KEY),
 * kept apart from AUTH_SECRET so one leaked or rotated secret doesn't expose
 * or break the other's data. Returns null when it isn't set: values are then
 * still sealed with the older AUTH_SECRET key (see lib/crypto.ts). A value
 * that is set but too short, or the same as AUTH_SECRET, is a setup mistake:
 * production refuses to use it, and other places ignore it.
 */
export function dataEncryptionKey(): string | null {
  const value = (process.env.DATA_ENCRYPTION_KEY ?? "").trim();
  if (!value) return null;
  const sameAsAuth = value === (process.env.AUTH_SECRET ?? "").trim();
  if (value.length >= 32 && !sameAsAuth) return value;
  if (process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build") {
    throw new Error("DATA_ENCRYPTION_KEY must be at least 32 characters and different from AUTH_SECRET.");
  }
  return null;
}
