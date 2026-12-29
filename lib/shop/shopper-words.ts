// The lines a shopper's account forms show (step 7). Pure, so the client
// forms import it. The page words themselves are the drawings' (canvas 2
// GR-signup, GR-signin, GR-forgot, GR-reset); the error lines below are not
// drawn on any GR screen, so they reuse the owner's approved lines word for
// word (components/auth/errors.ts, lib/dashboard/security-text.ts).

/** GR-signup: "At least 12 characters. A short sentence works well." (12, approved 29 Dec) */
export const SIGNUP_MIN_PASSWORD = 12;
/** GR-reset: "Use at least 12 characters. …" */
export const RESET_MIN_PASSWORD = 12;
export const MAX_PASSWORD = 128;
export const MAX_NAME = 80;
export const MAX_EMAIL = 254;

export const SHOPPER_ERRORS = {
  /** Sign-in: the same line for an unknown email and a wrong password. */
  wrongDetails: "Wrong email or password. Check them and try again.",
  tooMany: "Too many tries. Wait a minute, then try again.",
  /** Your details: the email couldn't be changed (taken here, or the save
   *  didn't land). New, approved in principle 29 Dec. */
  emailNotChanged: "We couldn't change your email. Check it and try again.",
  badEmail: "That doesn't look like an email address. Check it and try again.",
  name: `Enter your name (up to ${MAX_NAME} characters).`,
  signupShort: `Use a password of at least ${SIGNUP_MIN_PASSWORD} characters.`,
  resetShort: `Use at least ${RESET_MIN_PASSWORD} characters.`,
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

// ─────────── the account pages (GR-details, GR-password, GR-delete, GR-address-new) ───────────

/** GR-password: the same 12 as sign-up and reset (approved 29 Dec). */
export const CHANGE_MIN_PASSWORD = SIGNUP_MIN_PASSWORD;
export const MAX_PHONE = 20;
/** Saved addresses one shopper may keep in one store. "Add an address" hides at this many. */
export const MAX_ADDRESSES = 20;

export const ADDRESS_MAX = {
  label: 40,
  recipient: 80,
  phone: MAX_PHONE,
  street: 120,
  complex: 80,
  suburb: 80,
  city: 80,
  postalCode: 4,
} as const;

/** GR-address-new's Province list (drawn: a select showing "Gauteng"). */
export const PROVINCES = ["Eastern Cape", "Free State", "Gauteng", "KwaZulu-Natal", "Limpopo", "Mpumalanga", "Northern Cape", "North West", "Western Cape"] as const;

/** Lines no GR screen draws: the checkout's own words (CheckoutForm) and the
 *  owner's approved password lines (lib/dashboard/security-text.ts). */
export const ACCOUNT_ERRORS = {
  required: "Required",
  phone: "Use only numbers, spaces and + ( ) -",
  /** Not drawn anywhere: needs the owner's yes (listed in the report). */
  postalCode: "Use the 4 digits of the postal code.",
  wrongPassword: "That isn't your current password. Try again.",
  sameAsCurrent: "Use a new password, not your current one.",
} as const;

export type DetailsField = "firstName" | "lastName" | "email" | "phone" | "current";
export type DetailsErrors = Partial<Record<DetailsField | "form", string>>;
export type PasswordErrors = Partial<Record<"current" | "next" | "again" | "form", string>>;
export type DeleteErrors = Partial<Record<"password" | "confirm" | "form", string>>;
export type AddressField = keyof typeof ADDRESS_MAX | "province";
export type AddressErrors = Partial<Record<AddressField | "form", string>>;

/** Digits, spaces and + ( ) -, with 9 to 15 digits (the checkout's rule). */
export function looksLikePhone(v: string): boolean {
  if (!/^[0-9 +()-]+$/.test(v)) return false;
  const digits = v.replace(/\D/g, "").length;
  return digits >= 9 && digits <= 15;
}
