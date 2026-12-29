// The lines a shopper's account forms show (step 7). Pure, so the client
// forms import it. The page words themselves are the drawings' (canvas 2
// GR-signup, GR-signin, GR-forgot, GR-reset); the error lines below are not
// drawn on any GR screen, so they reuse the owner's approved lines word for
// word (components/auth/errors.ts, lib/dashboard/security-text.ts).

/** GR-signup: "At least 10 characters. A short sentence works well." */
export const SIGNUP_MIN_PASSWORD = 10;
/** GR-reset: "Use at least 12 characters. …" */
export const RESET_MIN_PASSWORD = 12;
export const MAX_PASSWORD = 128;
export const MAX_NAME = 80;
export const MAX_EMAIL = 254;

export const SHOPPER_ERRORS = {
  /** Sign-in: the same line for an unknown email and a wrong password. */
  wrongDetails: "Wrong email or password. Check them and try again.",
  emailTaken: "That email already has an account. Sign in instead.",
  tooMany: "Too many tries. Wait a minute, then try again.",
  badEmail: "That doesn't look like an email address. Check it and try again.",
  name: `Enter your name (up to ${MAX_NAME} characters).`,
  signupShort: `Use a password of at least ${SIGNUP_MIN_PASSWORD} characters.`,
  resetShort: "Use at least 12 characters.",
  noMatch: "These don’t match. Type the new password again.",
  /** Approved 28 Dec: under a field that is too long. */
  tooLong: "Make this shorter.",
} as const;

export type SignupField = "firstName" | "lastName" | "email" | "password";
export type SignupErrors = Partial<Record<SignupField | "form", string>>;
export type SigninErrors = Partial<Record<"email" | "password" | "form", string>>;
export type ResetErrors = Partial<Record<"next" | "again", string>>;

export function looksLikeEmail(email: string): boolean {
  return email.length <= MAX_EMAIL && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
