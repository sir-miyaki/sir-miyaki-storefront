// Per-account lock against password guessing. Better Auth's own limits count
// tries per IP address, so someone guessing one owner's password from many
// addresses (or a botnet) is never slowed down. This counts failed sign-ins per
// email address instead: after LOCK_AFTER failures in LOCK_WINDOW_MS, sign-in
// for that address answers "too many tries" until the oldest failure ages out,
// even with the right password. A successful sign-in clears the count.
//
// Only a hash of the email typed is stored, never the email or the password,
// and rows older than the window are deleted.
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";

export const LOCK_AFTER = 10;
export const LOCK_WINDOW_MS = 15 * 60_000;

/** The email as Better Auth looks it up, hashed; null when it isn't one. */
export function emailKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 254) return null;
  return createHash("sha256").update(`kgosi-login:${email}`).digest("hex");
}

export async function isLocked(key: string, now = Date.now()): Promise<boolean> {
  const failures = await prisma.loginFailure.count({
    where: { emailHash: key, createdAt: { gt: new Date(now - LOCK_WINDOW_MS) } },
  });
  return failures >= LOCK_AFTER;
}

export async function recordFailure(key: string, now = Date.now()): Promise<void> {
  await prisma.loginFailure.create({ data: { emailHash: key, createdAt: new Date(now) } });
  await prisma.loginFailure.deleteMany({ where: { createdAt: { lt: new Date(now - LOCK_WINDOW_MS) } } });
}

export async function clearFailures(key: string): Promise<void> {
  await prisma.loginFailure.deleteMany({ where: { emailHash: key } });
}
