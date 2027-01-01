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
import { readFileSync } from "node:fs";
import { VISIT_CONSENT_COOKIE } from "@/lib/visit-consent";
import { dayKey } from "@/lib/dashboard/figures";
import { loadFigures } from "@/lib/dashboard/figures-data";
import { STORE_VISIT_LIMIT, TAG_CAP_PER_DAY, VISIT_LIMIT, countVisit, ipLimitKey, handleStoreView, heldSecretDay, isBot, isPrefetch, pruneVisitTags, pruneVisitTagsDaily, recordStoreView, visitDay, visitTag } from "@/lib/visits";
import { hit } from "@/lib/rate-limit";

const OK = `${VISIT_CONSENT_COOKIE}=1`;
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
    expect(heldSecretDay()).toBe("2031-03-11");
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
    await handleStoreView(storeId, new Headers({ cookie: OK, "user-agent": CHROME, "x-real-ip": "203.0.113.1" }));
    expect(await total(today)).toBe(before);
    session.current = { user: { id: "someone-else" } };
    await handleStoreView(storeId, new Headers({ cookie: OK, "user-agent": "Googlebot/2.1", "x-real-ip": "203.0.113.2" }));
    await handleStoreView(storeId, new Headers({ cookie: OK, "user-agent": CHROME, "x-real-ip": "203.0.113.3", "next-router-prefetch": "1" }));
    expect(await total(today)).toBe(before);
    await handleStoreView(storeId, new Headers({ cookie: OK, "user-agent": CHROME, "x-real-ip": "203.0.113.4" }));
    expect(await total(today)).toBe(before + 1);
  });

  it("counts after the page is sent, and never breaks the page", async () => {
    const today = visitDay();
    const before = await total(today);
    requestHeaders = new Headers({ cookie: OK, "user-agent": CHROME, "x-real-ip": "203.0.113.9" });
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

describe("privacy and abuse limits", () => {
  it("forgets yesterday's secret and deletes its tags after midnight, even with no visit", async () => {
    const day1 = new Date("2033-05-01T10:00:00Z");
    expect(await countVisit(storeId, "198.51.100.20", CHROME, day1)).toBe(true);
    expect(heldSecretDay()).toBe("2033-05-01");
    expect(await prisma.storeVisitTag.count({ where: { storeId, day: visitDay(day1) } })).toBe(1);
    // Nobody visits the next day; the owner loads the Overview instead.
    const store = await prisma.store.findUniqueOrThrow({ where: { id: storeId }, include: { subscription: true } });
    await loadFigures(store, new Date("2033-05-02T07:00:00Z"));
    expect(await prisma.storeVisitTag.count({ where: { storeId, day: visitDay(day1) } })).toBe(0);
    expect(heldSecretDay()).toBeNull();
    // The secret is never written to the database: there's no table for it.
    expect("visitSecret" in prisma).toBe(false);
    expect(readFileSync("prisma/schema.prisma", "utf8")).not.toMatch(/model VisitSecret/);
    expect(await total(visitDay(day1))).toBe(1);
  });

  it("clears yesterday's tags when the app starts", async () => {
    const yesterday = new Date(Date.now() - 86_400_000);
    await countVisit(storeId, "198.51.100.21", CHROME, yesterday);
    expect(await prisma.storeVisitTag.count({ where: { storeId, day: visitDay(yesterday) } })).toBe(1);
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    const { register } = await import("@/instrumentation");
    await register();
    vi.unstubAllEnvs();
    expect(await prisma.storeVisitTag.count({ where: { storeId, day: visitDay(yesterday) } })).toBe(0);
  });

  it("prunes at most once a day per process", async () => {
    const at = new Date("2034-01-05T09:00:00Z");
    await pruneVisitTagsDaily(at);
    const spy = vi.spyOn(prisma.storeVisitTag, "deleteMany");
    await pruneVisitTagsDaily(new Date("2034-01-05T20:00:00Z"));
    expect(spy).not.toHaveBeenCalled();
    await pruneVisitTagsDaily(new Date("2034-01-05T22:00:00Z"));
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("caps a flood of rotating browsers from one address", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    const at = new Date("2035-02-02T09:00:00Z");
    let counted = 0;
    for (let i = 0; i < VISIT_LIMIT.limit + 10; i++) if (await countVisit(storeId, "198.51.100.30", `${CHROME} r${i}`, at)) counted++;
    expect(counted).toBe(VISIT_LIMIT.limit);
    expect(await total(visitDay(at))).toBe(VISIT_LIMIT.limit);
    // An hour later the address may count again.
    expect(await countVisit(storeId, "198.51.100.30", `${CHROME} later`, new Date(at.getTime() + 3_600_001))).toBe(true);
    vi.unstubAllEnvs();
  });

  it("limits an IPv6 address by its /64 network and an IPv4 address by itself", () => {
    expect(ipLimitKey("2001:db8:aa:bb:1:2:3:4")).toBe("2001:db8:aa:bb::/64");
    expect(ipLimitKey("2001:0DB8:00aa:00bb::9")).toBe("2001:db8:aa:bb::/64");
    expect(ipLimitKey("[2001:db8::1]:443")).toBe("2001:db8:0:0::/64");
    expect(ipLimitKey("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
    expect(ipLimitKey("::")).toBe("0:0:0:0::/64");
    expect(ipLimitKey("::ffff:198.51.100.7")).toBe("198.51.100.7");
    expect(ipLimitKey("::198.51.100.7")).toBe("198.51.100.7");
    expect(ipLimitKey("198.51.100.7")).toBe("198.51.100.7");
    expect(ipLimitKey("unknown")).toBe("unknown");
    expect(ipLimitKey("1:2:3")).toBe("1:2:3");
    expect(ipLimitKey("1::2::3")).toBe("1::2::3");
    expect(ipLimitKey("zz:1::")).toBe("zz:1::");
    expect(ipLimitKey("12345:1:2:3::")).toBe("12345:1:2:3::");
  });

  it("caps a flood of rotating IPv6 addresses from one /64 network", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    const at = new Date("2035-05-05T09:00:00Z");
    let counted = 0;
    for (let i = 0; i < VISIT_LIMIT.limit + 10; i++) if (await countVisit(storeId, `2001:db8:5:6:${i.toString(16)}::1`, CHROME, at)) counted++;
    expect(counted).toBe(VISIT_LIMIT.limit);
    expect(await total(visitDay(at))).toBe(VISIT_LIMIT.limit);
    // Another network still counts.
    expect(await countVisit(storeId, "2001:db8:5:7::1", CHROME, at)).toBe(true);
    vi.unstubAllEnvs();
  });

  it("caps a store's new visits an hour from all addresses together", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    const at = new Date("2035-06-06T09:00:00Z");
    for (let i = 0; i < STORE_VISIT_LIMIT.limit - 1; i++) hit(`visit-store:${storeId}`, STORE_VISIT_LIMIT, at.getTime());
    expect(await countVisit(storeId, "198.51.100.60", CHROME, at)).toBe(true);
    expect(await countVisit(storeId, "198.51.100.61", CHROME, at)).toBe(false);
    expect(await total(visitDay(at))).toBe(1);
    expect(await countVisit(storeId, "198.51.100.62", CHROME, new Date(at.getTime() + 3_600_001))).toBe(true);
    vi.unstubAllEnvs();
  });

  it("stops counting a store past the day's tag cap", async () => {
    const at = new Date("2036-03-03T09:00:00Z");
    const day = visitDay(at);
    await prisma.storeVisitTag.createMany({ data: Array.from({ length: TAG_CAP_PER_DAY }, (_, i) => ({ tag: `cap-${SUFFIX}-${i}`, storeId, day })) });
    expect(await countVisit(storeId, "198.51.100.40", CHROME, at)).toBe(false);
    expect(await total(day)).toBe(0);
    await pruneVisitTags(new Date("2036-03-04T09:00:00Z"));
    expect(await prisma.storeVisitTag.count({ where: { storeId, day } })).toBe(0);
  }, 60_000);

  it("counts two first visits at once, and one person once", async () => {
    const at = new Date("2037-04-04T09:00:00Z");
    const both = await Promise.all([countVisit(storeId, "198.51.100.50", CHROME, at), countVisit(storeId, "198.51.100.51", CHROME, at)]);
    expect(both).toEqual([true, true]);
    const same = await Promise.all([countVisit(storeId, "198.51.100.52", CHROME, at), countVisit(storeId, "198.51.100.52", CHROME, at)]);
    expect(same.filter(Boolean)).toHaveLength(1);
    expect(await total(visitDay(at))).toBe(3);
  });

  it("the privacy page says what the code does", async () => {
    const page = readFileSync("app/privacy/page.tsx", "utf8").replace(/\s+/g, " ");
    expect(page).toContain("We count visits only after you agree in the cookie box");
    expect(page).toContain("a tag that changes every day and keeps no IP address");
    expect(page).toContain("Store owners see totals, where visits came from and the most viewed products.");
    // Deleted every night: a tag from before today never survives a prune.
    const at = new Date("2038-06-06T21:00:00Z");
    await countVisit(storeId, "198.51.100.60", CHROME, at);
    await pruneVisitTagsDaily(new Date("2038-06-06T22:00:00Z"));
    expect(await prisma.storeVisitTag.count({ where: { storeId, day: visitDay(at) } })).toBe(0);
    // No IP address: tags are hashes, and the tables have no address column.
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    const models = schema.slice(schema.indexOf("model StoreVisitDay"), schema.indexOf("}", schema.indexOf("model StoreVisitTag")));
    expect(models.replace(/\/\/\/.*$/gm, "")).not.toMatch(/\bip\b|address/i);
    // Only a daily total: one row per store per day.
    expect(await total(visitDay(at))).toBe(1);
  });

  it("splits the South African day at 22:00 UTC, for counting and for the figures", () => {
    expect(visitDay(new Date("2026-12-27T21:59:59Z")).toISOString().slice(0, 10)).toBe("2026-12-27");
    expect(visitDay(new Date("2026-12-27T22:00:00Z")).toISOString().slice(0, 10)).toBe("2026-12-28");
    expect(dayKey(new Date("2026-12-27T21:59:59Z"))).toBe("2026-12-27");
    expect(dayKey(new Date("2026-12-27T22:00:00Z"))).toBe("2026-12-28");
  });
});
