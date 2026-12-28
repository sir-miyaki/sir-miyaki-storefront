// The owner's forgot-password steps (designs KW-forgot, KW-forgot-sent,
// KW-reset and KW-reset-done, approved 28 Dec 2026). Server only.
//
// - Better Auth makes the token (24 random characters), keeps it for 30
//   minutes and uses it up when the password is saved, so a link works once.
// - The answer to "Send reset link" is the same whether or not the address
//   has an account: Better Auth answers the same either way, and only a store
//   owner is emailed (lib/email/owner-queue.ts). Over the per-address limit
//   it still reads as sent, but nothing more goes out.
// - Both steps count against per-IP limits (lib/rate-limit.ts); the Better
//   Auth endpoints themselves answer only the server (SERVER_ONLY_PATHS).
// - Saving a new password ends every sign-in (revokeSessionsOnPasswordReset),
//   then signs the person in here: KW-reset-done says "You're signed in".
import { isAPIError } from "better-auth/api";
import { auth } from "@/lib/kgosi-auth";
import { clearFailures, emailKey } from "@/lib/login-guard";
import { LIMITS, clientIp, hit, rateLimitEnabled } from "@/lib/rate-limit";
import { publicUrl } from "@/lib/secret";
import { RESET_PATH } from "@/lib/email/account-emails";
import { MAX_EMAIL, MAX_PASSWORD, MIN_PASSWORD, looksLikeEmail } from "@/components/auth/errors";
import { PASSWORD_ERRORS, TOO_LONG, TOO_MANY } from "@/lib/dashboard/security-text";

export type RequestResult = { ok: true; email: string } | { ok: false; error: string };

/** The email field's line when what was typed isn't an email address. */
export const BAD_EMAIL = "That doesn't look like an email address. Check it and try again.";

/** Better Auth's tokens are 24 letters and digits. */
export function cleanToken(raw: unknown): string | null {
  return typeof raw === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(raw) ? raw : null;
}

/** "Send reset link" and "Send it again". */
export async function requestReset(rawEmail: unknown, headers: Headers): Promise<RequestResult> {
  const typed = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  if (typed.length > MAX_EMAIL) return { ok: false, error: TOO_LONG };
  if (!looksLikeEmail(typed)) return { ok: false, error: BAD_EMAIL };
  if (rateLimitEnabled() && !hit(`reset-ask:${clientIp(headers)}`, LIMITS.resetRequest).ok) return { ok: false, error: TOO_MANY };
  if (rateLimitEnabled() && !hit(`reset-email:${typed}`, LIMITS.resetPerEmail).ok) return { ok: true, email: typed };
  try {
    await auth.api.requestPasswordReset({ body: { email: typed, redirectTo: `${publicUrl()}${RESET_PATH}` } });
  } catch {
    // Never shows: the answer is the same for every address.
    console.error("[password-reset] request failed", { status: "failed" });
  }
  return { ok: true, email: typed };
}

/** Is this token still good (not used, not past its 30 minutes)? */
export async function tokenIsLive(token: string | null, now: Date = new Date()): Promise<string | null> {
  if (!token) return null;
  const ctx = await auth.$context;
  const row = await ctx.internalAdapter.findVerificationValue(`reset-password:${token}`);
  if (!row || !(new Date(row.expiresAt) > now)) return null;
  const user = await ctx.internalAdapter.findUserById(row.value);
  return user ? user.email.toLowerCase() : null;
}

export type ResetErrors = { next?: string; again?: string };
export type ResetResult = { ok: true; twoStep: boolean } | { ok: false; errors: ResetErrors } | { ok: false; expired: true };

export function resetErrors(next: string, again: string): ResetErrors {
  const errors: ResetErrors = {};
  if (next.length > MAX_PASSWORD) errors.next = TOO_LONG;
  else if (next.length < MIN_PASSWORD) errors.next = PASSWORD_ERRORS.tooShort;
  if (!errors.next && again !== next) errors.again = PASSWORD_ERRORS.noMatch;
  return errors;
}

/** "Save new password": saves it with the token (used once), then signs in. */
export async function resetWithToken(rawToken: unknown, next: string, again: string, headers: Headers): Promise<ResetResult> {
  const errors = resetErrors(next, again);
  if (Object.keys(errors).length) return { ok: false, errors };
  if (rateLimitEnabled() && !hit(`reset-save:${clientIp(headers)}`, LIMITS.resetPassword).ok) return { ok: false, errors: { next: TOO_MANY } };
  const token = cleanToken(rawToken);
  const email = await tokenIsLive(token);
  if (!token || !email) return { ok: false, expired: true };
  try {
    await auth.api.resetPassword({ body: { token, newPassword: next } });
  } catch (e) {
    if (isAPIError(e)) return { ok: false, expired: true };
    throw e;
  }
  // A new password ends any lock from wrong guesses at the old one.
  const key = emailKey(email);
  if (key) await clearFailures(key);
  const res = (await auth.api.signInEmail({ body: { email, password: next }, headers })) as { twoFactorRedirect?: boolean } | null;
  return { ok: true, twoStep: !!res && res.twoFactorRedirect === true };
}
