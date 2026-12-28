// Build plan step 3 (A): store visits counted without cookies. One person
// opening a store on one day is one visit; the next day counts again. Only a
// daily total is kept; today's tags and secret are pruned once the day is over;
// the IP address is never stored; bots, prefetches and the store's own team
// are left out; counting happens after the page is sent.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const session: { current: null | { user: { id: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", async (orig) => {
  const real = await orig<typeof import("@/lib/kgosi-auth")>();
  return { auth: { ...real.auth, api: { ...real.auth.api, getSession: vi.fn(async () => session.current) } } };
});
const afterCalls: (() => Promise<void>)[] = [];
let requestHeaders = new Headers();
let headersFail = false;
vi.mock("next/headers", () => ({
  headers: async () => {
    if (headersFail) throw new Error("outside a request");
    return requestHeaders;
  },
}));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => Promise<void>) => afterCalls.push(fn) }));

import { prisma } from "@/lib/db";
import { countVisit, handleStoreView, isBot, isPrefetch, pruneVisitTags, recordStoreView, visitDay, visitTag } from "@/lib/visits";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const CHROME = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
let storeId = "";
let ownerId = "";

beforeEach(async () => {
  session.current = null;
  headersFail = false;
  afterCalls.length = 0;
  if (!storeId) {
    ownerId = `vis-${SUFFIX}`;
    await prisma.user.create({ data: { id: ownerId, email: `${ownerId}@example.test`, name: "O", role: "member" } });
    const s = await prisma.store.create({ data: { slug: `vis-${SUFFIX}`, name: "Visits", members: { create: { userId: ownerId, role: "owner" } } } });
    storeId = s.id;
  }
});
afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: storeId } });
  await prisma.user.deleteMany({ where: { id: ownerId } });
});

const total = async (day: Date) => (await prisma.storeVisitDay.findUnique({ where: { storeId_day: { storeId, day } } }))?.count ?? 0;

describe("counting a visit", () => {
  it("counts one person once a day, and again the next day", async () => {
    const day1 = new Date("2031-03-10T08:00:00Z");
    expect(await countVisit(storeId, "198.51.100.7", CHROME, day1)).toBe(true);
    expect(await countVisit(storeId, "198.51.100.7", CHROME, new Date("2031-03-10T20:00:00Z"))).toBe(false);
    expect(await countVisit(storeId, "198.51.100.8", CHROME, day1)).toBe(true);
    expect(await total(visitDay(day1))).toBe(2);
    // The next day in South Africa (22:30 UTC is 00:30 there) counts again, and prunes the day before.
    const day2 = new Date("2031-03-10T22:30:00Z");
    expect(visitDay(day2).toISOString().slice(0, 10)).toBe("2031-03-11");
    expect(await countVisit(storeId, "198.51.100.7", CHROME, day2)).toBe(true);
    expect(await total(visitDay(day2))).toBe(1);
    expect(await prisma.storeVisitTag.count({ where: { day: { lt: visitDay(day2) } } })).toBe(0);
    expect(await prisma.visitSecret.count({ where: { day: { lt: visitDay(day2) } } })).toBe(0);
    // Only the totals stay; the IP address is stored nowhere.
    const tags = await prisma.storeVisitTag.findMany({ where: { day: visitDay(day2) } });
    expect(tags.every((t) => /^[0-9a-f]{64}$/.test(t.tag) && !t.tag.includes("198.51"))).toBe(true);
    await pruneVisitTags(new Date("2031-03-12T08:00:00Z"));
    expect(await prisma.storeVisitTag.count({ where: { day: { lte: visitDay(day2) } } })).toBe(0);
    expect(await total(visitDay(day1))).toBe(2);
  });

  it("scrambles with the day's secret, so a tag can't be traced to an address", () => {
    const a = visitTag(Buffer.alloc(32, 1), "s", "1.2.3.4", "ua");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(visitTag(Buffer.alloc(32, 2), "s", "1.2.3.4", "ua")).not.toBe(a);
    expect(visitTag(Buffer.alloc(32, 1), "t", "1.2.3.4", "ua")).not.toBe(a);
  });

  it("leaves out bots, link previews and prefetches", () => {
    for (const ua of ["", "Googlebot/2.1", "facebookexternalhit/1.1", "WhatsApp/2.23", "curl/8.0", "python-requests/2.31", "Mozilla/5.0 HeadlessChrome/120"]) expect(isBot(ua)).toBe(true);
    expect(isBot(CHROME)).toBe(false);
    expect(isPrefetch(new Headers({ "next-router-prefetch": "1" }))).toBe(true);
    expect(isPrefetch(new Headers({ "sec-purpose": "prefetch;prerender" }))).toBe(true);
    expect(isPrefetch(new Headers({ purpose: "prefetch" }))).toBe(true);
    expect(isPrefetch(new Headers({ "x-middleware-prefetch": "1" }))).toBe(true);
    expect(isPrefetch(new Headers())).toBe(false);
  });

  it("doesn't count the store's own team, a bot or a prefetch", async () => {
    const today = visitDay();
    const before = await total(today);
    session.current = { user: { id: ownerId } };
    await handleStoreView(storeId, new Headers({ "user-agent": CHROME, "x-real-ip": "203.0.113.1" }));
    expect(await total(today)).toBe(before);
    session.current = { user: { id: "someone-else" } };
    await handleStoreView(storeId, new Headers({ "user-agent": "Googlebot/2.1", "x-real-ip": "203.0.113.2" }));
    await handleStoreView(storeId, new Headers({ "user-agent": CHROME, "x-real-ip": "203.0.113.3", "next-router-prefetch": "1" }));
    expect(await total(today)).toBe(before);
    await handleStoreView(storeId, new Headers({ "user-agent": CHROME, "x-real-ip": "203.0.113.4" }));
    expect(await total(today)).toBe(before + 1);
  });

  it("counts after the page is sent, and never breaks the page", async () => {
    const today = visitDay();
    const before = await total(today);
    requestHeaders = new Headers({ "user-agent": CHROME, "x-real-ip": "203.0.113.9" });
    await recordStoreView(storeId);
    expect(await total(today)).toBe(before);
    expect(afterCalls).toHaveLength(1);
    await afterCalls[0]();
    expect(await total(today)).toBe(before + 1);
    // A store that's gone: the count fails quietly.
    await recordStoreView("no-such-store");
    await expect(afterCalls[1]()).resolves.toBeUndefined();
    headersFail = true;
    await expect(recordStoreView(storeId)).resolves.toBeUndefined();
  });
});
