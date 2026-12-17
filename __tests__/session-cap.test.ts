// No sign-in lasts more than 30 days from when it started (security review
// finding 7). The cap is a database trigger (migration
// 20261213120000_sign_in_protection), so every Better Auth endpoint honours
// it, including the refresh Better Auth does when a session is used.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHmac, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/kgosi-auth";
import { authSecret, publicUrl } from "@/lib/secret";

const RUN = randomBytes(4).toString("hex");
const BASE = publicUrl();
const DAY = 86_400_000;
const userId = `cap-${RUN}`;

beforeAll(async () => {
  await prisma.user.create({ data: { id: userId, email: `cap-${RUN}@example.com`, name: "Cap Test" } });
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.$disconnect();
});

async function makeSession(createdDaysAgo: number, expiresInDays: number) {
  const now = Date.now();
  return prisma.session.create({
    data: {
      id: `s-${RUN}-${randomBytes(3).toString("hex")}`,
      token: randomBytes(24).toString("hex"),
      userId,
      createdAt: new Date(now - createdDaysAgo * DAY),
      expiresAt: new Date(now + expiresInDays * DAY),
    },
  });
}

describe("30-day session cap", () => {
  it("caps a new session's expiry at 30 days after it started", async () => {
    const s = await makeSession(31, 7);
    expect(s.expiresAt.getTime()).toBe(s.createdAt.getTime() + 30 * DAY);
    expect(s.expiresAt.getTime()).toBeLessThan(Date.now());
  });

  it("leaves a younger session's expiry alone", async () => {
    const s = await makeSession(1, 7);
    expect(s.expiresAt.getTime()).toBeGreaterThan(Date.now() + 6 * DAY);
  });

  it("doesn't let a refresh push expiry past 30 days or move the start", async () => {
    const s = await makeSession(29, 1);
    const later = await prisma.session.update({
      where: { id: s.id },
      data: { expiresAt: new Date(Date.now() + 7 * DAY), createdAt: new Date() },
    });
    expect(later.createdAt.getTime()).toBe(s.createdAt.getTime());
    expect(later.expiresAt.getTime()).toBe(s.createdAt.getTime() + 30 * DAY);
  });

  // The session cookie as Better Auth signs it.
  const cookieFor = (token: string) =>
    `kgosi.session_token=${encodeURIComponent(`${token}.${createHmac("sha256", authSecret()).update(token).digest("base64")}`)}`;

  async function sessionUser(token: string) {
    const res = await auth.handler(
      new Request(`${BASE}/api/kauth/get-session`, { headers: { cookie: cookieFor(token), origin: BASE } }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user?: { id: string } } | null;
    return body?.user?.id ?? null;
  }

  it("makes Better Auth treat a session older than 30 days as signed out", async () => {
    // The same cookie works for a younger session, so a null below is the cap.
    expect(await sessionUser((await makeSession(1, 7)).token)).toBe(userId);
    expect(await sessionUser((await makeSession(31, 7)).token)).toBeNull();
  });
});
