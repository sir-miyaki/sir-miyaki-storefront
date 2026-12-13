// Sign-in protection against password guessing (security review finding 1):
// the per-account lock in lib/login-guard.ts, Better Auth's per-IP limits kept
// in Postgres, and only the proxy's X-Real-Ip counting as the caller's address.
// Runs the real Better Auth handler against the test database.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/kgosi-auth";
import { LOCK_AFTER, LOCK_WINDOW_MS, clearFailures, emailKey, isLocked, recordFailure } from "@/lib/login-guard";
import { publicUrl } from "@/lib/secret";

const RUN = randomBytes(4).toString("hex");
// The address Better Auth was set up with, so the origin check passes.
const BASE = publicUrl();
const PASSWORD = "correct horse battery staple";
const victim = `lock-victim-${RUN}@example.com`;
const other = `lock-other-${RUN}@example.com`;
const ids: string[] = [];
let ipSeq = 0;
// A fresh address per try, like a botnet would use. The run id keeps parallel
// or repeated runs from sharing addresses in the stored rate limits.
const nextIp = () => `10.${parseInt(RUN.slice(0, 2), 16)}.${parseInt(RUN.slice(2, 4), 16)}.${++ipSeq}`;

async function makeUser(email: string) {
  const id = `u-${RUN}-${ids.length}`;
  ids.push(id);
  await prisma.user.create({ data: { id, email, name: "Lock Test", emailVerified: false } });
  await prisma.account.create({
    data: { id: `a-${id}`, accountId: id, providerId: "credential", userId: id, password: await hashPassword(PASSWORD) },
  });
}

function signIn(email: string, password: string, headers: Record<string, string> = {}) {
  return auth.handler(
    new Request(`${BASE}/api/kauth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, "x-real-ip": nextIp(), ...headers },
      body: JSON.stringify({ email, password }),
    }),
  );
}

async function failures(email: string) {
  return prisma.loginFailure.count({ where: { emailHash: emailKey(email)! } });
}

beforeAll(async () => {
  await makeUser(victim);
  await makeUser(other);
});

afterAll(async () => {
  for (const e of [victim, other, `nobody-${RUN}@example.com`]) await clearFailures(emailKey(e)!);
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.rateLimit.deleteMany({ where: { key: { contains: `10.${parseInt(RUN.slice(0, 2), 16)}.` } } });
  await prisma.$disconnect();
});

describe("emailKey", () => {
  it("is the same for any case or spacing and never the email itself", () => {
    expect(emailKey(" Owner@Example.COM ")).toBe(emailKey("owner@example.com"));
    expect(emailKey("owner@example.com")).toMatch(/^[0-9a-f]{64}$/);
    expect(emailKey("owner@example.com")).not.toContain("owner");
  });

  it("ignores anything that isn't an email-sized string", () => {
    expect(emailKey(undefined)).toBeNull();
    expect(emailKey(42)).toBeNull();
    expect(emailKey("   ")).toBeNull();
    expect(emailKey(`${"a".repeat(250)}@x.co`)).toBeNull();
  });
});

describe("per-account lock", () => {
  it("locks an account after repeated wrong passwords from many addresses, even for the right password", async () => {
    for (let i = 0; i < LOCK_AFTER; i++) {
      const res = await signIn(victim, `wrong password ${i}`);
      expect(res.status).toBe(401);
    }
    const locked = await signIn(victim, PASSWORD);
    expect(locked.status).toBe(429);
    expect(locked.headers.get("set-cookie") ?? "").not.toContain("session_token");
    // Another account is untouched.
    const fine = await signIn(other, PASSWORD);
    expect(fine.status).toBe(200);
  });

  it("answers an unknown email the same way, so the lock doesn't reveal who has an account", async () => {
    const nobody = `nobody-${RUN}@example.com`;
    for (let i = 0; i < LOCK_AFTER; i++) expect((await signIn(nobody, `guess ${i}`)).status).toBe(401);
    expect((await signIn(nobody, PASSWORD)).status).toBe(429);
  });

  it("clears the count after a successful sign-in", async () => {
    await clearFailures(emailKey(other)!);
    for (let i = 0; i < LOCK_AFTER - 1; i++) expect((await signIn(other, `typo ${i}`)).status).toBe(401);
    expect(await failures(other)).toBe(LOCK_AFTER - 1);
    expect((await signIn(other, PASSWORD)).status).toBe(200);
    expect(await failures(other)).toBe(0);
  });

  it("opens again once the failures are older than the lock window", async () => {
    const key = emailKey(other)!;
    const now = Date.now();
    for (let i = 0; i < LOCK_AFTER; i++) await recordFailure(key, now - LOCK_WINDOW_MS + 60_000);
    expect(await isLocked(key, now)).toBe(true);
    expect(await isLocked(key, now + 61_000)).toBe(false);
    // recordFailure also deletes rows that have aged out.
    await recordFailure(key, now + LOCK_WINDOW_MS + 120_000);
    expect(await failures(other)).toBe(1);
    await clearFailures(key);
  });

  it("stores only a hash of the email typed", async () => {
    await recordFailure(emailKey(other)!);
    const rows = await prisma.loginFailure.findMany({ where: { emailHash: emailKey(other)! } });
    expect(rows.length).toBe(1);
    expect(JSON.stringify(rows)).not.toContain("lock-other");
    await clearFailures(emailKey(other)!);
  });
});

describe("per-address limit", () => {
  it("is kept in the database and counts only X-Real-Ip, not a made-up X-Forwarded-For", async () => {
    const ip = nextIp();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      // A new forged X-Forwarded-For every time: it must not buy fresh tries.
      const res = await signIn(`spray-${RUN}-${i}@example.com`, "wrong password", {
        "x-real-ip": ip,
        "x-forwarded-for": `203.0.113.${i + 1}`,
      });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses[5]).toBe(429);
    const stored = await prisma.rateLimit.findMany({ where: { key: { contains: ip } } });
    expect(stored.length).toBeGreaterThan(0);
    for (let i = 0; i < 6; i++) await clearFailures(emailKey(`spray-${RUN}-${i}@example.com`)!);
  });
});
