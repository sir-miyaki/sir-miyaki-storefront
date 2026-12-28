// The sign-in step that asks for the code (design KW-2fa). After a right
// password for someone with two-step sign-in on, Better Auth's two-factor
// plugin signs nobody in yet: it sets a short-lived signed cookie (10 minutes)
// naming a waiting sign-in. This reads that cookie, checks its signature with
// the auth secret, and finds whose sign-in it is, so the page can say
// "Two-step sign-in is on for <email>". Server only.
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { auth } from "@/lib/kgosi-auth";

/** The plugin's cookie name, before Better Auth adds its prefix. */
const TWO_FACTOR_COOKIE = "two_factor";

/** The value of a cookie Better Auth signed ("value.signature"), or null when
 *  the signature isn't the auth secret's. */
export function readSignedValue(raw: string | undefined, secret: string): string | null {
  if (!raw) return null;
  let v = raw;
  if (v.includes("%")) {
    try {
      v = decodeURIComponent(v);
    } catch {
      return null;
    }
  }
  const dot = v.lastIndexOf(".");
  if (dot < 1) return null;
  const value = v.slice(0, dot);
  const given = Buffer.from(v.slice(dot + 1), "base64");
  const want = createHmac("sha256", secret).update(value).digest();
  return given.length === want.length && timingSafeEqual(given, want) ? value : null;
}

/** Whose sign-in is waiting for a code in this browser, if any. */
export async function waitingSignIn(now: Date = new Date()): Promise<{ email: string } | null> {
  const ctx = await auth.$context;
  const name = ctx.createAuthCookie(TWO_FACTOR_COOKIE).name;
  const id = readSignedValue((await cookies()).get(name)?.value, ctx.secret);
  if (!id) return null;
  const row = await ctx.internalAdapter.findVerificationValue(id);
  if (!row || !(new Date(row.expiresAt) > now)) return null;
  const user = await ctx.internalAdapter.findUserById(row.value);
  return user ? { email: user.email.toLowerCase() } : null;
}
