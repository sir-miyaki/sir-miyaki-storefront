// Per-account lock against password guessing. Better Auth's own limits count
// tries per IP address, so someone guessing one owner's password from many
// addresses (or a botnet) is never slowed down. This counts failed sign-ins per
// email address instead: after LOCK_AFTER failures in LOCK_WINDOW_MS, sign-in
// for that address answers "too many tries" until the oldest failure ages out,
// even with the right password. A successful sign-in clears the count.
//
// Every try takes a place before the password is checked (reserveTry), inside
// a transaction that holds a lock for that email, so a burst of tries sent at
// the same moment can't all slip past the count. A wrong password keeps its
// place as a failure; another answer from Better Auth (such as a malformed
// email) gives it back. A crash before Better Auth answers keeps the place,
// which errs on the side of locking.
//
// Only a hash of the email typed is stored, never the email or the password,
// and rows older than the window are deleted now and then.
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";

export const LOCK_AFTER = 10;
export const LOCK_WINDOW_MS = 15 * 60_000;
// Arbitrary number that keeps these advisory locks apart from any others.
const LOCK_CLASS = 4710002;
// Old rows are pruned on about one try in PRUNE_EVERY.
const PRUNE_EVERY = 50;

/** The email as Better Auth looks it up, hashed; null when nothing was typed. */
export function emailKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (!email) return null;
  return createHash("sha256").update(`kgosi-login:${email}`).digest("hex");
}

function since(now: number) {
  return new Date(now - LOCK_WINDOW_MS);
}

export async function isLocked(key: string, now = Date.now()): Promise<boolean> {
  const failures = await prisma.loginFailure.count({ where: { emailHash: key, createdAt: { gt: since(now) } } });
  return failures >= LOCK_AFTER;
}

/**
 * Takes a place for one sign-in try. Returns false, without taking one, when
 * the account is already locked. Throws if the lock can't be had quickly; the
 * caller treats that as locked, so a flood can't wait its way past the count.
 */
export async function reserveTry(key: string, now = Date.now()): Promise<boolean> {
  const taken = await prisma.$transaction(
    async (tx) => {
      // Waits (briefly) for any other try on the same email to finish counting.
      // The lock is held only for the count and one insert.
      await tx.$executeRaw`SET LOCAL lock_timeout = '2s'`;
      await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(${LOCK_CLASS}::int, hashtext(${key}))) AS held`;
      const failures = await tx.loginFailure.count({ where: { emailHash: key, createdAt: { gt: since(now) } } });
      if (failures >= LOCK_AFTER) return false;
      await tx.loginFailure.create({ data: { emailHash: key, createdAt: new Date(now) } });
      return true;
    },
    { maxWait: 2_000, timeout: 5_000 },
  );
  if (taken && Math.random() * PRUNE_EVERY < 1) await pruneFailures(now);
  return taken;
}

/**
 * Gives back one place taken for this email (a try that wasn't a wrong
 * password). One statement, skipping rows another release is deleting, so two
 * releases at once give back two places. Never stops the sign-in itself.
 */
export async function releaseTry(key: string): Promise<void> {
  try {
    await prisma.$executeRaw`
      DELETE FROM "kgosi_login_failure" WHERE "id" = (
        SELECT "id" FROM "kgosi_login_failure" WHERE "emailHash" = ${key}
        ORDER BY "createdAt" DESC LIMIT 1 FOR UPDATE SKIP LOCKED
      )`;
  } catch (err) {
    console.error("login-guard: could not give back a try", err instanceof Error ? err.message : err);
  }
}

/** Records a failure directly (used by tests and tools; sign-in uses reserveTry). */
export async function recordFailure(key: string, now = Date.now()): Promise<void> {
  await prisma.loginFailure.create({ data: { emailHash: key, createdAt: new Date(now) } });
}

/** Deletes failures that no longer count towards any lock. */
export async function pruneFailures(now = Date.now()): Promise<number> {
  const { count } = await prisma.loginFailure.deleteMany({ where: { createdAt: { lt: since(now) } } });
  return count;
}

/** Clears the count after a successful sign-in. Never stops the sign-in itself. */
export async function clearFailures(key: string): Promise<void> {
  try {
    await prisma.loginFailure.deleteMany({ where: { emailHash: key } });
  } catch (err) {
    console.error("login-guard: could not clear failures", err instanceof Error ? err.message : err);
  }
}
