// One use per authenticator code (OWASP ASVS 2.8.4). An authenticator code is
// good for its own 30-second step and one step either side, so without this a
// code seen over someone's shoulder, or sent twice, would sign in again for
// up to 90 seconds. Every right code's step is stored on the two-factor row
// (lastTotpStep), and a code whose step is at or below the stored one is
// refused. The step is claimed in one conditional UPDATE, so of two requests
// sent at the same moment with the same code only one can pass.
// Used by the sign-in code step (lib/kgosi-auth.ts, before
// /two-factor/verify-totp) and by "Turn on" on OS-2fa-setup
// (lib/dashboard/security.ts). Server only.
import { symmetricDecrypt } from "better-auth/crypto";
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { prisma } from "@/lib/db";

export const BASE32_PREFIX = "base32:";
const PERIOD_MS = 30_000;
/** Steps either side of now that Better Auth's verify accepts. */
const WINDOW = 1;

type SecretKey = Parameters<typeof symmetricDecrypt>[0]["key"];

/** The base32 key a stored (encrypted) secret holds, or null. */
export async function readTotpKey(key: SecretKey, stored: string): Promise<string | null> {
  const plain = await symmetricDecrypt({ key, data: stored }).catch(() => "");
  return plain.startsWith(BASE32_PREFIX) ? plain.slice(BASE32_PREFIX.length).toUpperCase() : null;
}

/** The time step a right 6-digit code belongs to, or null for a wrong code. */
export async function stepOf(base32Key: string, code: string, now = Date.now()): Promise<number | null> {
  if (!/^\d{6}$/.test(code)) return null;
  const otp = createOTP(new Uint8Array(base32.decode(base32Key)));
  const at = Math.floor(now / PERIOD_MS);
  let found: number | null = null;
  // Every step is checked, so a right code takes as long as a wrong one.
  for (let s = at - WINDOW; s <= at + WINDOW; s++) {
    if ((await otp.hotp(s)) === code && found === null) found = s;
  }
  return found;
}

/** Claims a step for this row: true only if no code of this step or a later
 *  one has been used. One statement, so two claims at once can't both win. */
export async function claimStep(twoFactorId: string, step: number): Promise<boolean> {
  const { count } = await prisma.twoFactor.updateMany({
    where: { id: twoFactorId, OR: [{ lastTotpStep: null }, { lastTotpStep: { lt: step } }] },
    data: { lastTotpStep: step },
  });
  return count === 1;
}

export type CodeCheck = "wrong" | "used" | "ok";

/** Checks a code against the row and, when right and new, claims its step. */
export async function spendTotpCode(key: SecretKey, row: { id: string; secret: string }, code: string, now = Date.now()): Promise<CodeCheck> {
  const k = await readTotpKey(key, row.secret);
  const step = k ? await stepOf(k, code, now) : null;
  if (step === null) return "wrong";
  return (await claimStep(row.id, step)) ? "ok" : "used";
}
