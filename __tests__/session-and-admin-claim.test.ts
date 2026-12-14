// Session age limit and the staging admin claim allowlist (security review
// findings 7 and 11). The session itself is mocked like the other platform
// tests; the session rows and users are real rows in the test database.
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";

const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: async () => session.current } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

import { prisma } from "@/lib/db";
import { adminClaimAllowed, adminClaimOpen, claimAdmin, getViewer, MAX_SESSION_AGE_MS, type Viewer } from "@/lib/platform";

const RUN = randomBytes(4).toString("hex");
const userIds: string[] = [];
const saved = { APP_ENV: process.env.APP_ENV, KGOSI_ADMIN_EMAILS: process.env.KGOSI_ADMIN_EMAILS };

async function makeUser(tag: string): Promise<Viewer> {
  const id = `sessage-${tag}-${RUN}`;
  const email = `sessage-${tag}-${RUN}@example.test`;
  await prisma.user.create({ data: { id, email, name: tag } });
  userIds.push(id);
  return { id, email, name: tag, role: "member" };
}

async function makeSession(user: Viewer, ageMs: number) {
  const createdAt = new Date(Date.now() - ageMs);
  return prisma.session.create({
    data: {
      id: `s-${user.id}-${ageMs}`,
      token: `t-${user.id}-${ageMs}-${randomBytes(6).toString("hex")}`,
      userId: user.id,
      createdAt,
      expiresAt: new Date(Date.now() + 86_400_000),
    },
  });
}

function restore(key: keyof typeof saved) {
  if (saved[key] === undefined) delete process.env[key];
  else process.env[key] = saved[key];
}

afterEach(() => {
  session.current = null;
  restore("APP_ENV");
  restore("KGOSI_ADMIN_EMAILS");
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

describe("session age limit", () => {
  it("keeps a session that is younger than the limit", async () => {
    const user = await makeUser("fresh");
    const row = await makeSession(user, MAX_SESSION_AGE_MS - 3_600_000);
    session.current = { user: { ...user, role: "member" }, session: { id: row.id, createdAt: row.createdAt } };
    expect((await getViewer())?.id).toBe(user.id);
    expect(await prisma.session.count({ where: { id: row.id } })).toBe(1);
  });

  it("ends a session older than the limit, even one still in use", async () => {
    const user = await makeUser("old");
    const row = await makeSession(user, MAX_SESSION_AGE_MS + 60_000);
    // The date can come back as text when Better Auth reads it from its cookie cache.
    session.current = { user: { ...user, role: "member" }, session: { id: row.id, createdAt: row.createdAt.toISOString() } };
    expect(await getViewer()).toBeNull();
    expect(await prisma.session.count({ where: { id: row.id } })).toBe(0);
  });

  it("ends a session whose start date can't be read", async () => {
    const user = await makeUser("baddate");
    const row = await makeSession(user, 60_000);
    session.current = { user: { ...user, role: "member" }, session: { id: row.id, createdAt: "not a date" } };
    expect(await getViewer()).toBeNull();
    expect(await prisma.session.count({ where: { id: row.id } })).toBe(0);
  });

  it("ends a session with no start date", async () => {
    const user = await makeUser("nodate");
    const row = await makeSession(user, 60_000);
    session.current = { user: { ...user, role: "member" }, session: { id: row.id } };
    expect(await getViewer()).toBeNull();
    expect(await prisma.session.count({ where: { id: row.id } })).toBe(0);
  });

  it("is 30 days", () => {
    expect(MAX_SESSION_AGE_MS).toBe(30 * 24 * 60 * 60 * 1000);
  });
});

describe("staging admin claim allowlist", () => {
  it("lets anyone claim while KGOSI_ADMIN_EMAILS is empty, and only the listed emails once it is set", () => {
    delete process.env.KGOSI_ADMIN_EMAILS;
    expect(adminClaimAllowed("anyone@example.test")).toBe(true);
    process.env.KGOSI_ADMIN_EMAILS = " Boss@Example.test , second@example.test ,";
    expect(adminClaimAllowed("boss@example.test")).toBe(true);
    expect(adminClaimAllowed(" SECOND@example.test")).toBe(true);
    expect(adminClaimAllowed("intruder@example.test")).toBe(false);
    expect(adminClaimAllowed("")).toBe(false);
  });

  it("hides the claim from, and refuses it to, anyone not on the list", async () => {
    const intruder = await makeUser("intruder");
    process.env.APP_ENV = "staging";
    process.env.KGOSI_ADMIN_EMAILS = `boss-${RUN}@example.test`;
    expect(await adminClaimOpen(intruder.email)).toBe(false);
    // Even if someone posts the claim form directly, the server says no.
    expect(await claimAdmin(intruder)).toBe(false);
    expect((await prisma.user.findUnique({ where: { id: intruder.id } }))?.role).toBe("member");
  });

  it("stays closed off staging, whatever the list says", async () => {
    const boss = await makeUser("boss");
    delete process.env.APP_ENV;
    process.env.KGOSI_ADMIN_EMAILS = boss.email;
    expect(await adminClaimOpen(boss.email)).toBe(false);
    expect(await claimAdmin(boss)).toBe(false);
  });

  it("lets a listed email claim on staging when nobody is admin yet", async () => {
    const boss = await makeUser("listed");
    process.env.APP_ENV = "staging";
    process.env.KGOSI_ADMIN_EMAILS = boss.email.toUpperCase();
    // Nobody may be admin for the claim to open, so any admins in the test
    // database step down for this test and are put back afterwards.
    const admins = (await prisma.user.findMany({ where: { role: "kgosi_admin" }, select: { id: true } })).map((a) => a.id);
    await prisma.user.updateMany({ where: { id: { in: admins } }, data: { role: "member" } });
    try {
      expect(await adminClaimOpen(boss.email)).toBe(true);
      expect(await claimAdmin(boss)).toBe(true);
      expect((await prisma.user.findUnique({ where: { id: boss.id } }))?.role).toBe("kgosi_admin");
    } finally {
      await prisma.user.update({ where: { id: boss.id }, data: { role: "member" } });
      await prisma.user.updateMany({ where: { id: { in: admins } }, data: { role: "kgosi_admin" } });
    }
  });
});
