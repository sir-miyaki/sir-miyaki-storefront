// Turns a Better Auth error response into a plain, friendly sentence. Never
// includes anything the person typed (least of all the password).

/** KW-2fa-wrong's red, for a wrong field's edge and the line under it. */
export const ALERT = "#8C2F23";
/** A wrong field's edge, as KW-2fa-wrong draws it. */
export const WRONG_EDGE = { borderColor: ALERT, borderWidth: 2 } as const;

export const MIN_PASSWORD = 12;
export const MAX_PASSWORD = 128;
export const MAX_NAME = 80;
export const MAX_EMAIL = 254;

export const ERRORS = {
  wrongDetails: "Wrong email or password. Check them and try again.",
  emailTaken: "That email already has an account. Sign in instead.",
  tooManyTries: "Too many tries. Wait a minute, then try again.",
  badEmail: "That doesn't look like an email address. Check it and try again.",
  shortPassword: `Use a password of at least ${MIN_PASSWORD} characters.`,
  longPassword: `Use a password of at most ${MAX_PASSWORD} characters.`,
  name: `Enter your name (up to ${MAX_NAME} characters).`,
  offline: "We couldn't reach Kgosi. Check your connection and try again.",
  generic: "Something went wrong on our side. Try again in a moment.",
} as const;

export type AuthMode = "signin" | "signup";

/** Reads the status and the Better Auth error code, never the raw message. */
export async function friendlyError(res: Response, mode: AuthMode): Promise<string> {
  if (res.status === 429) return ERRORS.tooManyTries;
  let code = "";
  try {
    const body: unknown = await res.json();
    if (body && typeof body === "object" && "code" in body && typeof body.code === "string") {
      code = body.code;
    }
  } catch {
    // Not JSON: fall back to the status below.
  }
  if (code.startsWith("USER_ALREADY_EXISTS")) return ERRORS.emailTaken;
  if (code === "INVALID_EMAIL_OR_PASSWORD") return ERRORS.wrongDetails;
  if (code === "INVALID_EMAIL") return mode === "signin" ? ERRORS.wrongDetails : ERRORS.badEmail;
  if (code === "PASSWORD_TOO_SHORT") return ERRORS.shortPassword;
  if (code === "PASSWORD_TOO_LONG") return ERRORS.longPassword;
  if (res.status === 401 || res.status === 403) return ERRORS.wrongDetails;
  if (res.status === 422 && mode === "signup") return ERRORS.emailTaken;
  return ERRORS.generic;
}

/** Plain email shape check before we bother the server. */
export function looksLikeEmail(email: string): boolean {
  return email.length <= MAX_EMAIL && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
