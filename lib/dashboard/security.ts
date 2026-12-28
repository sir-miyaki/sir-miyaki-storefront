// Settings, Security for one signed-in person (build plan step 4): the
// password, two-step sign-in and where they're signed in. Server only.
//
// Security rules (OWASP ASVS V2 and V3, the owner's list of 28 Dec 2026):
// - changing the password needs the current one, and ends every other sign-in
//   (Better Auth's changePassword with revokeOtherSessions; this one stays);
// - the authenticator secret and the backup codes are stored encrypted with
//   the auth secret, exactly as Better Auth's two-factor plugin stores them,
//   so its sign-in step reads them; they are never logged, and the codes are
//   handed back once, when they are made;
// - turning two-step sign-in on or off needs the password, which counts
//   against the sign-in account lock;
// - signing a device out only ever touches this person's own sessions;
// - a device shows as its browser and system and a day, never a town or an
//   address (no lookup of any kind).
import { randomBytes, randomUUID } from "node:crypto";
import { isAPIError } from "better-auth/api";
import { symmetricDecrypt, symmetricEncrypt, verifyPassword } from "better-auth/crypto";
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { prisma } from "@/lib/db";
import { auth, backupCodes } from "@/lib/kgosi-auth";
import { clearFailures, emailKey, reserveTry } from "@/lib/login-guard";
import { BASE32_PREFIX, readTotpKey, spendTotpCode } from "@/lib/totp-step";
import { PASSWORD_ERRORS, deviceFrom, passwordErrors, type Device, type PasswordErrors } from "./security-text";

const ISSUER = "Kgosi";

async function secretKey() {
  return (await auth.$context).secretConfig;
}

// ------------------------------------------------------------ the page --

export interface SessionRow extends Device {
  id: string;
  current: boolean;
  lastUsedAt: Date;
}

export interface SecurityState {
  /** When the password was last set: the sign-in account's last change. */
  passwordChangedAt: Date | null;
  twoStep: { on: false } | { on: true; enabledAt: Date | null; codesLeft: number };
  /** This device first, then the rest, most recently used first. */
  sessions: SessionRow[];
}

export async function loadSecurity(userId: string, currentSessionId: string | null, now: Date = new Date()): Promise<SecurityState> {
  const [account, user, tf, sessions] = await Promise.all([
    prisma.account.findFirst({ where: { userId, providerId: "credential" }, select: { updatedAt: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { twoFactorEnabled: true } }),
    prisma.twoFactor.findFirst({ where: { userId, verified: true } }),
    prisma.session.findMany({ where: { userId, expiresAt: { gt: now } }, orderBy: { updatedAt: "desc" } }),
  ]);
  let twoStep: SecurityState["twoStep"] = { on: false };
  if (user?.twoFactorEnabled && tf) {
    twoStep = { on: true, enabledAt: tf.enabledAt, codesLeft: await codesLeft(tf.backupCodes) };
  }
  const rows: SessionRow[] = sessions.map((s) => ({
    id: s.id,
    current: s.id === currentSessionId,
    lastUsedAt: s.updatedAt,
    ...deviceFrom(s.userAgent),
  }));
  rows.sort((a, b) => Number(b.current) - Number(a.current));
  return { passwordChangedAt: account?.updatedAt ?? null, twoStep, sessions: rows };
}

async function codesLeft(stored: string): Promise<number> {
  try {
    const codes: unknown = JSON.parse(await symmetricDecrypt({ key: await secretKey(), data: stored }));
    return Array.isArray(codes) ? codes.length : 0;
  } catch {
    return 0;
  }
}

// ------------------------------------------------------------ password --

export type PasswordResult = { ok: true } | { ok: false; errors: PasswordErrors };

/** OS-security-pw: Better Auth checks the current password, saves the new
 *  one, ends every other sign-in and gives this device a fresh session. */
export async function changePassword(headers: Headers, current: string, next: string, again: string): Promise<PasswordResult> {
  const errors = passwordErrors(current, next, again);
  if (Object.keys(errors).length) return { ok: false, errors };
  try {
    await auth.api.changePassword({ headers, body: { currentPassword: current, newPassword: next, revokeOtherSessions: true } });
    return { ok: true };
  } catch (e) {
    if (isAPIError(e) && e.body?.code === "INVALID_PASSWORD") return { ok: false, errors: { current: PASSWORD_ERRORS.wrongCurrent } };
    throw e;
  }
}

async function passwordIsRight(userId: string, password: string): Promise<boolean> {
  if (!password || password.length > 128) return false;
  const account = await prisma.account.findFirst({ where: { userId, providerId: "credential" }, select: { password: true } });
  if (!account?.password) return false;
  return verifyPassword({ hash: account.password, password });
}

// ------------------------------------------------------------ devices --

/** OS-session-out: one of this person's other sessions ends. Returns the
 *  device it was, or null when there was no such session of theirs. */
export async function signOutSession(userId: string, currentSessionId: string | null, sessionId: string): Promise<Device | null> {
  if (!sessionId || sessionId === currentSessionId) return null;
  const s = await prisma.session.findFirst({ where: { id: sessionId, userId } });
  if (!s) return null;
  await prisma.session.deleteMany({ where: { id: s.id, userId } });
  return deviceFrom(s.userAgent);
}

/** OS-session-out-all: every session of this person's except this one. */
export async function signOutOthers(userId: string, currentSessionId: string): Promise<number> {
  const { count } = await prisma.session.deleteMany({ where: { userId, NOT: { id: currentSessionId } } });
  return count;
}

// ------------------------------------------------------------ two-step --

export interface TwoStepSetup {
  /** otpauth:// link the QR code holds. */
  uri: string;
  /** The key under the code, for typing in. */
  key: string;
}

function keyBytes(key: string): Uint8Array {
  return new Uint8Array(base32.decode(key));
}

/** How long a key started with the password waits for its first code. */
export const SETUP_MS = 15 * 60_000;

export type PasswordCheck = "ok" | "wrong" | "locked";

/** The password for turning two-step sign-in on (OS-2fa-password) or off
 *  (OS-2fa-off). It counts against the same per-account lock as signing in
 *  (lib/login-guard.ts, kept in Postgres): ten wrong passwords in 15 minutes,
 *  here or at sign-in, and all of them answer "too many tries" until the
 *  oldest ages out. */
export async function checkPassword(userId: string, password: string): Promise<PasswordCheck> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  const lock = emailKey(user?.email);
  if (!lock) return "wrong";
  // If the count can't be checked in time, answer as if locked.
  if (!(await reserveTry(lock).catch(() => false))) return "locked";
  if (!(await passwordIsRight(userId, password))) return "wrong";
  await clearFailures(lock);
  return "ok";
}

/** "Continue" on OS-2fa-password: with the right password, a new
 *  authenticator key, kept unconfirmed until a right code comes back
 *  (OS-2fa-setup). Starting again replaces an unconfirmed key; nothing is
 *  made while two-step sign-in is already on. */
export async function startTwoStep(userId: string, password: string, now: Date = new Date()): Promise<PasswordCheck | "on"> {
  if (await prisma.twoFactor.findFirst({ where: { userId, verified: true } })) return "on";
  const check = await checkPassword(userId, password);
  if (check !== "ok") return check;
  // 20 random bytes (160 bits, RFC 6238's HMAC-SHA1 key length).
  const key = base32.encode(randomBytes(20), { padding: false });
  const k = await secretKey();
  const secret = await symmetricEncrypt({ key: k, data: BASE32_PREFIX + key });
  // Codes are made when two-step sign-in is confirmed; until then the row
  // holds an encrypted empty list.
  const empty = await symmetricEncrypt({ key: k, data: "[]" });
  await prisma.$transaction([
    prisma.twoFactor.deleteMany({ where: { userId } }),
    prisma.twoFactor.create({ data: { id: randomUUID(), userId, secret, backupCodes: empty, verified: false, startedAt: now } }),
  ]);
  return "ok";
}

/** The unconfirmed key the password started, while it is fresh. */
function freshPending(userId: string, now: Date) {
  return prisma.twoFactor.findFirst({ where: { userId, verified: false, startedAt: { gt: new Date(now.getTime() - SETUP_MS) } } });
}

/** OS-2fa-setup for the key the password started (also after a reload or a
 *  wrong code: the same QR code, so the app just set up keeps working).
 *  Null when no password was given in the last 15 minutes. */
export async function pendingTwoStep(userId: string, email: string, now: Date = new Date()): Promise<TwoStepSetup | null> {
  const tf = await freshPending(userId, now);
  if (!tf) return null;
  const key = await readKey(tf.secret);
  return key ? { uri: createOTP(keyBytes(key)).url(ISSUER, email), key } : null;
}

async function readKey(stored: string): Promise<string | null> {
  return readTotpKey(await secretKey(), stored);
}

/** "Check code" on OS-2fa-setup: a right 6-digit code turns two-step sign-in
 *  on and makes eight backup codes, handed back this once (OS-2fa-codes). */
export async function confirmTwoStep(userId: string, code: string, now: Date = new Date()): Promise<string[] | null> {
  if (!/^\d{6}$/.test(code)) return null;
  const tf = await freshPending(userId, now);
  if (!tf) return null;
  // A code works once (ASVS 2.8.4): its step is claimed here, atomically.
  if ((await spendTotpCode(await secretKey(), tf, code)) !== "ok") return null;
  const codes = backupCodes();
  const stored = await symmetricEncrypt({ key: await secretKey(), data: JSON.stringify(codes) });
  await prisma.$transaction([
    prisma.twoFactor.update({ where: { id: tf.id }, data: { verified: true, backupCodes: stored, enabledAt: now, failedVerificationCount: 0, lockedUntil: null } }),
    prisma.user.update({ where: { id: userId }, data: { twoFactorEnabled: true } }),
  ]);
  return codes;
}

/** "New backup codes" on OS-2fa-on: eight fresh codes, the old ones stop
 *  working. Null when two-step sign-in is off. */
export async function newBackupCodes(userId: string): Promise<string[] | null> {
  const tf = await prisma.twoFactor.findFirst({ where: { userId, verified: true } });
  if (!tf) return null;
  const codes = backupCodes();
  const stored = await symmetricEncrypt({ key: await secretKey(), data: JSON.stringify(codes) });
  await prisma.twoFactor.update({ where: { id: tf.id }, data: { backupCodes: stored } });
  return codes;
}

export type TurnOffResult = "off" | "wrong" | "locked";

/** OS-2fa-off: with the right password (checkPassword's lock), two-step
 *  sign-in goes off and the key and backup codes are deleted. */
export async function turnOffTwoStep(userId: string, password: string): Promise<TurnOffResult> {
  const check = await checkPassword(userId, password);
  if (check !== "ok") return check;
  await prisma.$transaction([
    prisma.twoFactor.deleteMany({ where: { userId } }),
    prisma.user.update({ where: { id: userId }, data: { twoFactorEnabled: false } }),
  ]);
  return "off";
}
