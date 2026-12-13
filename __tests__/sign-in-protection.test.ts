// Sign-in protection against password guessing (security review finding 1):
// the per-account lock in lib/login-guard.ts, Better Auth's per-IP limits kept
// in Postgres, and only the proxy's X-Real-Ip counting as the caller's address.
// Runs the real Better Auth handler against the test database.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/kgosi-auth";
import {
  LOCK_AFTER,
  LOCK_WINDOW_MS,
  clearFailures,
  emailKey,
  isLocked,
  pruneFailures,
  recordFailure,
  releaseTry,
  reserveTry,
} from "@/lib/login-guard";
import { publicUrl } from "@/lib/secret";

const RUN = randomBytes(4).toString("hex");
// The address Better Auth was set up with, so the origin check passes.
const BASE = publicUrl();
const PASSWORD = "correct horse battery staple";
const victim = `lock-victim-${RUN}@example.com`;
const other = `lock-other-${RUN}@example.com`;
const racer = `lock-racer-${RUN}@example.com`;
const ids: string[] = [];
let ipSeq = 0;
// A fresh address per try, like a botnet would use. The run id keeps parallel
// or repeated runs from sharing addresses in the stored rate limits.
const NET = `10.${parseInt(RUN.slice(0, 2), 16)}.`;
const nextIp = () => {
  ipSeq++;
  return `${NET}${Math.floor(ipSeq / 250) % 250}.${(ipSeq % 250) + 1}`;
};

async function makeUser(email: string) {
  const id = `u-${RUN}-${ids.length}`;
  ids.push(id);
  await prisma.user.create({ data: { id, email, name: "Lock Test", emailVerified: false } });
  await prisma.account.create({
    data: { id: `a-${id}`, accountId: id, providerId: "credential", userId: id, password: await hashPassword(PASSWORD) },
  });
}

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return auth.handler(
    new Request(`${BASE}/api/kauth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, "x-real-ip": nextIp(), ...headers },
      body: JSON.stringify(body),
    }),
  );
}

function signIn(email: string, password: string, headers: Record<string, string> = {}) {
  return post("/sign-in/email", { email, password }, headers);
}

async function failures(email: string) {
  return prisma.loginFailure.count({ where: { emailHash: emailKey(email)! } });
}

beforeAll(async () => {
  await makeUser(victim);
  await makeUser(other);
  await makeUser(racer);
});

afterAll(async () => {
  for (const e of [victim, other, racer, `nobody-${RUN}@example.com`]) await clearFailures(emailKey(e)!);
  await prisma.user.deleteMany({ where: { OR: [{ id: { in: ids } }, { email: { contains: RUN } }] } });
  await prisma.rateLimit.deleteMany({ where: { OR: [{ key: { contains: NET } }, { key: { contains: "127.0.0.1" } }] } });
  await prisma.$disconnect();
});

describe("emailKey", () => {
  it("is the same for any case or spacing and never the email itself", () => {
    expect(emailKey(" Owner@Example.COM ")).toBe(emailKey("owner@example.com"));
    expect(emailKey("owner@example.com")).toMatch(/^[0-9a-f]{64}$/);
    expect(emailKey("owner@example.com")).not.toContain("owner");
  });

  it("counts any text typed, so an odd or overlong email still gets a count", () => {
    expect(emailKey(undefined)).toBeNull();
    expect(emailKey(42)).toBeNull();
    expect(emailKey("   ")).toBeNull();
    expect(emailKey(`${"a".repeat(250)}@x.co`)).toMatch(/^[0-9a-f]{64}$/);
    expect(emailKey("not-an-email")).toMatch(/^[0-9a-f]{64}$/);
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
    // Pruning deletes only rows that have aged out.
    await recordFailure(key, now + LOCK_WINDOW_MS + 120_000);
    expect(await pruneFailures(now + LOCK_WINDOW_MS + 120_000)).toBeGreaterThanOrEqual(LOCK_AFTER);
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

describe("tries sent at the same moment", () => {
  it("can't slip past the lock in a burst", async () => {
    const statuses = await Promise.all(
      Array.from({ length: 30 }, (_, i) => signIn(racer, `burst ${i}`).then((r) => r.status)),
    );
    expect(statuses.filter((s) => s === 401).length).toBe(LOCK_AFTER);
    expect(statuses.filter((s) => s === 429).length).toBe(30 - LOCK_AFTER);
    expect(await failures(racer)).toBe(LOCK_AFTER);
    // Locked tries took no place, so the count stays at the limit.
    expect((await signIn(racer, PASSWORD)).status).toBe(429);
    expect(await failures(racer)).toBe(LOCK_AFTER);
    await clearFailures(emailKey(racer)!);
  });

  it("reserveTry refuses once the limit is reached and releaseTry gives one place back", async () => {
    const key = emailKey(`reserve-${RUN}@example.com`)!;
    for (let i = 0; i < LOCK_AFTER; i++) expect(await reserveTry(key)).toBe(true);
    expect(await reserveTry(key)).toBe(false);
    await releaseTry(key);
    expect(await reserveTry(key)).toBe(true);
    await clearFailures(key);
    await releaseTry(key); // nothing left to give back: no error
  });

  it("gives back one place per release, even when releases run at once", async () => {
    const key = emailKey(`release-${RUN}@example.com`)!;
    for (let i = 0; i < 5; i++) await reserveTry(key);
    await Promise.all([releaseTry(key), releaseTry(key), releaseTry(key), releaseTry(key)]);
    expect(await prisma.loginFailure.count({ where: { emailHash: key } })).toBe(1);
    await clearFailures(key);
  });
});

describe("tries that aren't a wrong password", () => {
  it("doesn't count a malformed email", async () => {
    const res = await signIn("not-an-email", "whatever password");
    expect(res.status).toBe(400);
    expect(await failures("not-an-email")).toBe(0);
  });

  it("gives back the place of a try with an overlong password, even two at once", async () => {
    const email = `long-${RUN}@example.com`;
    const long = "x".repeat(200);
    const statuses = await Promise.all([signIn(email, long), signIn(email, long), signIn(email, long)]);
    expect(statuses.map((r) => r.status)).toEqual([400, 400, 400]);
    expect(await failures(email)).toBe(0);
  });

  it("doesn't count a try with no email", async () => {
    const res = await post("/sign-in/email", { password: "whatever password" });
    expect(res.status).toBe(400);
  });

  it("leaves sign-up alone", async () => {
    const email = `signup-${RUN}@example.com`;
    const res = await post("/sign-up/email", { email, password: PASSWORD, name: "Sign Up Test" });
    expect(res.status).toBe(200);
    expect(await failures(email)).toBe(0);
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

describe("callers that send only X-Forwarded-For", () => {
  it("share one bucket, so a made-up address buys no fresh tries", async () => {
    await prisma.rateLimit.deleteMany({ where: { key: { contains: "127.0.0.1" } } });
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await auth.handler(
        new Request(`${BASE}/api/kauth/sign-in/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: BASE, "x-forwarded-for": `198.51.100.${i + 1}` },
          body: JSON.stringify({ email: `xff-${RUN}-${i}@example.com`, password: "wrong password" }),
        }),
      );
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses[5]).toBe(429);
    for (let i = 0; i < 6; i++) await clearFailures(emailKey(`xff-${RUN}-${i}@example.com`)!);
    await prisma.rateLimit.deleteMany({ where: { key: { contains: "127.0.0.1" } } });
  });
});
