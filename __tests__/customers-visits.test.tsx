// Build plan step 14: the owner's Customers list (OS-customers, -none,
// -loading) and Store visits (FO-visits, FO-visits-none), phone and computer.
// Counts must match real orders and real visits; counting waits for the
// visitor's OK (GR-cookies) and keeps only a coarse source; product views
// count once per person per product per day; the pages are the owner's only.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { cloneElement, type ReactElement } from "react";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
const afterCalls: (() => Promise<void>)[] = [];
let requestHeaders = new Headers();
let headersFail = false;
vi.mock("next/headers", () => ({
  headers: async () => {
    if (headersFail) throw new Error("outside a request");
    return requestHeaders;
  },
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => Promise<void>) => afterCalls.push(fn) }));

import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { VISIT_CONSENT_COOKIE, VISIT_PING_PATH, consentCookie, countingAllowed } from "@/lib/visit-consent";
import { PING_LIMIT, storePath } from "@/lib/visit-path";
import { PRODUCT_TAG_CAP_PER_DAY, PRODUCT_VIEW_LIMIT, TAG_CAP_PER_DAY, countProductView, countVisit, handleProductView, handleStoreView, recordProductView, visitDay, visitSource } from "@/lib/visits";
import { loadFigures } from "@/lib/dashboard/figures-data";
import { shortName } from "@/lib/dashboard/alerts";
import { CUSTOMER_LIMIT, CUSTOMER_WORDS, customerCells, storeCustomers } from "@/lib/dashboard/customers";
import { DESK_BOX, PHONE_BOX, changeTag, drawVisits, scaleTop, visitsKick, visitsPage, type DayCount } from "@/lib/dashboard/visits-page";
import { storeFrame } from "@/lib/dashboard/frame";
import { moreSections } from "@/lib/dashboard/more";
import { POST as ping } from "@/app/api/visits/route";
import CustomersPage from "@/app/dashboard/[slug]/customers/page";
import { CustomersLoading } from "@/app/dashboard/[slug]/customers/ui";
import VisitsPage from "@/app/dashboard/[slug]/visits/page";
import { CookieBanner } from "@/app/_components/CookieBanner";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const CHROME = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const OK = `${VISIT_CONSENT_COOKIE}=1`;
const userIds: string[] = [];
const storeIds: string[] = [];
const p = <T,>(v: T) => Promise.resolve(v);

type U = { id: string; email: string; name: string; role: string };
let owner: U;
let staff: U;

async function makeUser(tag: string): Promise<U> {
  const id = `cv-${tag}-${SUFFIX}`;
  const u = { id, email: `${id}@example.test`, name: `Cv ${tag}`, role: "member" };
  await prisma.user.create({ data: u });
  userIds.push(id);
  return u;
}
async function makeStore(tag: string, extra: { isDemo?: boolean } = {}) {
  const s = await prisma.store.create({
    data: { slug: `cv-${tag}-${SUFFIX}`, name: `Cv ${tag}`, status: "open", isDemo: extra.isDemo ?? false, members: { create: [{ userId: owner.id, role: "owner" }, { userId: staff.id, role: "staff" }] } },
    include: { subscription: true },
  });
  storeIds.push(s.id);
  return s;
}
let refN = 0;
const order = (storeId: string, o: { email: string; name: string; total: number; status?: string; paidAt?: Date; shopperId?: string }) =>
  prisma.storeOrder.create({
    data: {
      reference: `CV-${SUFFIX}-${++refN}`.toUpperCase(),
      storeId,
      status: o.status ?? "paid",
      email: o.email,
      name: o.name,
      subtotalCents: o.total,
      totalCents: o.total,
      paidAt: o.paidAt ?? new Date("2026-12-17T09:00:00Z"),
      shopperId: o.shopperId,
    },
  });
const shopper = (storeId: string, email: string, first: string, last: string, createdAt = new Date()) =>
  prisma.shopper.create({ data: { storeId, email, firstName: first, lastName: last, passwordHash: "not-a-hash", createdAt } });

function signIn(u: U | null) {
  session.current = u ? { user: u } : null;
}

/** The digest Next puts on notFound()/redirect() errors. */
async function nextError(pr: Promise<unknown>): Promise<string> {
  try {
    await pr;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}

/** Customers streams its list in a Suspense: await the list and put it in place. */
async function showCustomers(slug: string) {
  const el = (await CustomersPage({ params: p({ slug }) })) as ReactElement<{ children: ReactElement<{ children: ReactElement<{ store: unknown }> }> }>;
  const suspense = el.props.children;
  const list = suspense.props.children;
  const body = await (list.type as (props: unknown) => Promise<ReactElement>)(list.props);
  return { view: render(cloneElement(el, {}, body)), fallback: suspense.props as unknown as { fallback: ReactElement } };
}

beforeAll(async () => {
  owner = await makeUser("owner");
  staff = await makeUser("staff");
});
beforeEach(() => {
  signIn(null);
  afterCalls.length = 0;
  headersFail = false;
  resetRateLimits();
});
afterEach(() => {
  cleanup();
  delete process.env.RATE_LIMIT;
});
afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

// ------------------------------------------------------------ consent --

describe("counting waits for the visitor's OK (GR-cookies)", () => {
  it("reads the consent cookie, and only a 1 counts", () => {
    expect(countingAllowed(null)).toBe(false);
    expect(countingAllowed("")).toBe(false);
    expect(countingAllowed(`a=b; ${OK}; c=d`)).toBe(true);
    expect(countingAllowed(`${VISIT_CONSENT_COOKIE}=0`)).toBe(false);
    expect(countingAllowed(`x${VISIT_CONSENT_COOKIE}=1`)).toBe(false);
    expect(consentCookie(true, true)).toBe(`${VISIT_CONSENT_COOKIE}=1; Path=/; Max-Age=31536000; SameSite=Lax; Secure`);
    expect(consentCookie(false, false)).toBe(`${VISIT_CONSENT_COOKIE}=0; Path=/; Max-Age=31536000; SameSite=Lax`);
  });

  it("counts nothing without the OK, and counts with it", async () => {
    const s = await makeStore("consent");
    const day = visitDay();
    const h = (extra: Record<string, string>) => new Headers({ "user-agent": CHROME, "x-real-ip": "203.0.113.70", ...extra });
    expect(await handleStoreView(s.id, h({}))).toBe(false);
    expect(await handleStoreView(s.id, h({ cookie: `${VISIT_CONSENT_COOKIE}=0` }))).toBe(false);
    expect(await prisma.storeVisitDay.count({ where: { storeId: s.id } })).toBe(0);
    expect(await handleStoreView(s.id, h({ cookie: OK }))).toBe(true);
    expect((await prisma.storeVisitDay.findUnique({ where: { storeId_day: { storeId: s.id, day } } }))?.count).toBe(1);
  });

  it("the banner writes the choice as a cookie and counts the page it was chosen on", async () => {
    window.localStorage.clear();
    document.cookie = `${VISIT_CONSENT_COOKIE}=; Max-Age=0; Path=/`;
    const calls: [string, RequestInit][] = [];
    const real = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push([String(url), init ?? {}]);
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    try {
      render(<CookieBanner />);
      fireEvent.click(screen.getByRole("button", { name: /reject|essential only|decline/i }));
      expect(document.cookie).toContain(`${VISIT_CONSENT_COOKIE}=0`);
      expect(calls).toHaveLength(0);
      cleanup();
      window.localStorage.clear();
      render(<CookieBanner />);
      fireEvent.click(screen.getByRole("button", { name: /accept/i }));
      expect(document.cookie).toContain(`${VISIT_CONSENT_COOKIE}=1`);
      expect(calls).toHaveLength(1);
      expect(calls[0][0]).toBe(VISIT_PING_PATH);
      expect(JSON.parse(String(calls[0][1].body))).toEqual({ path: window.location.pathname, referrer: document.referrer });
    } finally {
      globalThis.fetch = real;
      window.localStorage.clear();
    }
  });
});

// ------------------------------------------------------------ sources --

describe("where a visit came from", () => {
  it("keeps only a coarse source, from the referring site's name", () => {
    expect(visitSource(null, "kgosi.shop")).toBe("direct");
    expect(visitSource("", "kgosi.shop")).toBe("direct");
    expect(visitSource("https://kgosi.shop/other", "kgosi.shop")).toBe("direct");
    expect(visitSource("https://kgosi.shop:443/x", "kgosi.shop:443")).toBe("direct");
    expect(visitSource("https://web.whatsapp.com/", "kgosi.shop")).toBe("whatsapp");
    expect(visitSource("https://wa.me/27820000000", "kgosi.shop")).toBe("whatsapp");
    expect(visitSource("android-app://com.whatsapp/", "kgosi.shop")).toBe("whatsapp");
    expect(visitSource("https://l.instagram.com/?u=x", "kgosi.shop")).toBe("instagram");
    expect(visitSource("android-app://com.instagram.android", "kgosi.shop")).toBe("instagram");
    expect(visitSource("https://lm.facebook.com/l.php", "kgosi.shop")).toBe("facebook");
    expect(visitSource("https://m.facebook.com/", "kgosi.shop")).toBe("facebook");
    expect(visitSource("https://www.google.co.za/", "kgosi.shop")).toBe("google");
    expect(visitSource("https://www.bing.com/", "kgosi.shop")).toBe("other");
    expect(visitSource("https://notwhatsapp.com.evil.test/", "kgosi.shop")).toBe("other");
    expect(visitSource("not a url", "kgosi.shop")).toBe("other");
    expect(visitSource("file:///x", "kgosi.shop")).toBe("other");
  });

  it("adds a counted visit to its source's daily count, and no address anywhere", async () => {
    const s = await makeStore("sources");
    const at = new Date("2032-05-04T09:00:00Z");
    expect(await countVisit(s.id, "198.51.100.80", CHROME, at, "whatsapp")).toBe(true);
    expect(await countVisit(s.id, "198.51.100.80", CHROME, at, "whatsapp")).toBe(false);
    expect(await countVisit(s.id, "198.51.100.81", CHROME, at, "whatsapp")).toBe(true);
    expect(await countVisit(s.id, "198.51.100.82", CHROME, at)).toBe(true);
    const rows = await prisma.storeVisitSource.findMany({ where: { storeId: s.id }, orderBy: { source: "asc" } });
    expect(rows.map((r) => [r.source, r.count])).toEqual([
      ["direct", 1],
      ["whatsapp", 2],
    ]);
    // The sources add up to the day's visits.
    expect((await prisma.storeVisitDay.findUnique({ where: { storeId_day: { storeId: s.id, day: visitDay(at) } } }))?.count).toBe(3);
    // A source the table doesn't know is refused by the database.
    await expect(prisma.storeVisitSource.create({ data: { storeId: s.id, day: visitDay(at), source: "https://a.test/" } })).rejects.toThrow();
  });

  it("reads the referrer of the request, or the one the banner sends", async () => {
    const s = await makeStore("referrer");
    const h = new Headers({ cookie: OK, "user-agent": CHROME, "x-real-ip": "203.0.113.90", host: "kgosi.shop", referer: "https://l.instagram.com/" });
    expect(await handleStoreView(s.id, h)).toBe(true);
    const h2 = new Headers({ cookie: OK, "user-agent": CHROME, "x-real-ip": "203.0.113.91", host: "kgosi.shop", referer: "https://kgosi.shop/x" });
    expect(await handleStoreView(s.id, h2, "https://www.google.com/")).toBe(true);
    const rows = await prisma.storeVisitSource.findMany({ where: { storeId: s.id }, orderBy: { source: "asc" } });
    expect(rows.map((r) => r.source)).toEqual(["google", "instagram"]);
  });
});

// ------------------------------------------------------ product views --

describe("product views", () => {
  it("counts one person once per product per day, apart from visits", async () => {
    const s = await makeStore("views");
    const a = await prisma.storeProduct.create({ data: { storeId: s.id, name: "Shadow Hoodie", slug: "shadow-hoodie", priceCents: 185000 } });
    const b = await prisma.storeProduct.create({ data: { storeId: s.id, name: "Meridian Tee", slug: "meridian-tee", priceCents: 69000 } });
    const at = new Date("2032-06-01T08:00:00Z");
    expect(await countProductView(s.id, a.id, "198.51.100.1", CHROME, at)).toBe(true);
    expect(await countProductView(s.id, a.id, "198.51.100.1", CHROME, at)).toBe(false);
    expect(await countProductView(s.id, b.id, "198.51.100.1", CHROME, at)).toBe(true);
    expect(await countProductView(s.id, a.id, "198.51.100.2", CHROME, at)).toBe(true);
    // A product view isn't a visit: the same person still counts as a visit.
    expect(await countVisit(s.id, "198.51.100.1", CHROME, at)).toBe(true);
    const day = visitDay(at);
    const rows = await prisma.storeProductViewDay.findMany({ where: { storeId: s.id, day } });
    expect(Object.fromEntries(rows.map((r) => [r.productId, r.count]))).toEqual({ [a.id]: 2, [b.id]: 1 });
    // Another store's product never counts here.
    const other = await makeStore("views-other");
    expect(await countProductView(other.id, a.id, "198.51.100.3", CHROME, at)).toBe(false);
    // The next day counts again.
    expect(await countProductView(s.id, a.id, "198.51.100.1", CHROME, new Date("2032-06-02T08:00:00Z"))).toBe(true);
  });

  it("caps one address's product views an hour and a store's tags a day", async () => {
    process.env.RATE_LIMIT = "on";
    const s = await makeStore("views-cap");
    const at = new Date("2032-07-01T08:00:00Z");
    const ps = await Promise.all(
      Array.from({ length: 3 }, (_, i) => prisma.storeProduct.create({ data: { storeId: s.id, name: `P${i}`, slug: `p-${i}`, priceCents: 100 } })),
    );
    let counted = 0;
    for (let i = 0; i < PRODUCT_VIEW_LIMIT.limit + 5; i++) if (await countProductView(s.id, ps[i % 3].id, "198.51.100.9", `${CHROME} r${i}`, at)) counted++;
    expect(counted).toBe(PRODUCT_VIEW_LIMIT.limit);
    delete process.env.RATE_LIMIT;
    const day = visitDay(at);
    // Product views fill their own cap: product views stop, visits still count.
    await prisma.storeVisitTag.createMany({ data: Array.from({ length: PRODUCT_TAG_CAP_PER_DAY }, (_, i) => ({ tag: `pcap-${SUFFIX}-${i}`, storeId: s.id, day, product: true })) });
    expect(await countProductView(s.id, ps[0].id, "198.51.100.10", CHROME, at)).toBe(false);
    expect(await countVisit(s.id, "198.51.100.11", CHROME, at)).toBe(true);
    await prisma.storeVisitTag.deleteMany({ where: { storeId: s.id } });
    // Visits filling theirs never stop product views.
    await prisma.storeVisitTag.createMany({ data: Array.from({ length: TAG_CAP_PER_DAY }, (_, i) => ({ tag: `vcap-${SUFFIX}-${i}`, storeId: s.id, day })) });
    expect(await countVisit(s.id, "198.51.100.12", CHROME, at)).toBe(false);
    expect(await countProductView(s.id, ps[1].id, "198.51.100.12", CHROME, at)).toBe(true);
    await prisma.storeVisitTag.deleteMany({ where: { storeId: s.id } });
  }, 60_000);

  it("the product page counts after it is sent, with the OK, never for a bot", async () => {
    const s = await makeStore("views-page");
    const a = await prisma.storeProduct.create({ data: { storeId: s.id, name: "Shell Jacket", slug: "shell-jacket", priceCents: 229000 } });
    requestHeaders = new Headers({ cookie: OK, "user-agent": CHROME, "x-real-ip": "203.0.113.40" });
    await recordProductView(s.id, a.id);
    expect(afterCalls).toHaveLength(1);
    await afterCalls[0]();
    expect(await handleProductView(s.id, a.id, new Headers({ cookie: OK, "user-agent": "Googlebot/2.1", "x-real-ip": "203.0.113.41" }))).toBe(false);
    expect(await handleProductView(s.id, a.id, new Headers({ "user-agent": CHROME, "x-real-ip": "203.0.113.42" }))).toBe(false);
    // The store's own owner doesn't count.
    signIn(owner);
    expect(await handleProductView(s.id, a.id, new Headers({ cookie: OK, "user-agent": CHROME, "x-real-ip": "203.0.113.43" }))).toBe(false);
    signIn(null);
    const total = await prisma.storeProductViewDay.aggregate({ where: { storeId: s.id }, _sum: { count: true } });
    expect(total._sum.count).toBe(1);
    // A failure only loses the count, and outside a request nothing happens.
    await recordProductView(s.id, "gone");
    await expect(afterCalls[1]()).resolves.toBeUndefined();
    headersFail = true;
    await expect(recordProductView(s.id, a.id)).resolves.toBeUndefined();
  });
});

// ------------------------------------------------------- banner's ping --

describe("POST /api/visits (the banner's count)", () => {
  const req = (body: unknown, headers: Record<string, string> = {}) =>
    new NextRequest("https://kgosi.shop/api/visits", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", host: "kgosi.shop", cookie: OK, "user-agent": CHROME, "x-real-ip": "203.0.113.120", ...headers },
    });

  it("reads which store and product a path names", () => {
    expect(storePath("/shop-a")).toEqual({ store: "shop-a", product: null });
    expect(storePath("/shop-a/p/tee?x=1")).toEqual({ store: "shop-a", product: "tee" });
    expect(storePath("/shop-a/p/")).toEqual({ store: "shop-a", product: null });
    expect(storePath("/shop-a/aisles/1")).toEqual({ store: "shop-a", product: null });
    expect(storePath("/shop-a/p/%E0%A4%A")).toEqual({ store: "shop-a", product: null });
    expect(storePath("nope")).toBeNull();
    expect(storePath("//evil.test/")).toBeNull();
  });

  it("counts the visit and the product view, with the banner's referrer", async () => {
    const s = await makeStore("ping");
    const a = await prisma.storeProduct.create({ data: { storeId: s.id, name: "Grid Beanie", slug: "grid-beanie", priceCents: 39000 } });
    const res = await ping(req({ path: `/${s.slug}/p/grid-beanie`, referrer: "https://wa.me/x" }));
    expect(res.status).toBe(204);
    expect((await prisma.storeVisitSource.findMany({ where: { storeId: s.id } })).map((r) => r.source)).toEqual(["whatsapp"]);
    expect((await prisma.storeProductViewDay.findMany({ where: { storeId: s.id } })).map((r) => [r.productId, r.count])).toEqual([[a.id, 1]]);
    // The same person again that day adds nothing; the answer is the same.
    expect((await ping(req({ path: `/${s.slug}` }))).status).toBe(204);
    expect((await prisma.storeVisitDay.findMany({ where: { storeId: s.id } }))[0].count).toBe(1);
  });

  it("refuses another site, a bad or big body, and answers alike for any store", async () => {
    const s = await makeStore("ping-bad");
    expect((await ping(req({ path: `/${s.slug}` }, { "sec-fetch-site": "cross-site" }))).status).toBe(403);
    const noFetchSite = (origin?: string) => {
      const r = req({ path: `/${s.slug}` });
      r.headers.delete("sec-fetch-site");
      if (origin) r.headers.set("origin", origin);
      return r;
    };
    expect((await ping(noFetchSite())).status).toBe(403);
    expect((await ping(noFetchSite("https://evil.test"))).status).toBe(403);
    expect((await ping(noFetchSite("not a url"))).status).toBe(403);
    expect((await ping(noFetchSite("https://kgosi.shop"))).status).toBe(204);
    // No Origin and no sec-fetch-site at all: refused, and nothing counted.
    const bare = noFetchSite();
    expect(bare.headers.get("origin")).toBeNull();
    expect(bare.headers.get("sec-fetch-site")).toBeNull();
    const before = await prisma.storeVisitDay.count({ where: { storeId: s.id } });
    expect((await ping(bare)).status).toBe(403);
    expect(await prisma.storeVisitDay.count({ where: { storeId: s.id } })).toBe(before);
    expect((await ping(req("{not json"))).status).toBe(400);
    expect((await ping(req({ path: 5 }))).status).toBe(400);
    expect((await ping(req({ path: "/x", referrer: "r".repeat(5000) }))).status).toBe(413);
    expect((await ping(req({ path: "no-slash" }))).status).toBe(204);
    expect((await ping(req({ path: "/no-such-store-here" }))).status).toBe(204);
    expect((await ping(req({ path: `/${s.slug}/p/missing` }, { "x-real-ip": "203.0.113.121" }))).status).toBe(204);
    expect(await prisma.storeProductViewDay.count({ where: { storeId: s.id } })).toBe(0);
  });

  it("is rate-limited per address", async () => {
    process.env.RATE_LIMIT = "on";
    let last = 0;
    for (let i = 0; i <= PING_LIMIT.limit; i++) last = (await ping(req({ path: "no-slash" }, { "x-real-ip": "203.0.113.200" }))).status;
    expect(last).toBe(429);
  });
});

// ---------------------------------------------------------- customers --

describe("Customers (OS-customers)", () => {
  it("lists accounts and buyers, with paid orders only, newest order first", async () => {
    const s = await makeStore("cust");
    const lerato = await shopper(s.id, "lerato@example.test", "Lerato", "Mokoena", new Date("2026-11-01T00:00:00Z"));
    await shopper(s.id, "new@example.test", "Zola", "Dube", new Date("2026-12-10T00:00:00Z"));
    await shopper(s.id, "older@example.test", "Pule", "Sithole", new Date("2026-12-01T00:00:00Z"));
    await order(s.id, { email: "lerato@example.test", name: "Lerato Mokoena", total: 100000, paidAt: new Date("2026-12-10T08:00:00Z"), shopperId: lerato.id });
    await order(s.id, { email: "LERATO@example.test", name: "Lerato M", total: 94000, paidAt: new Date("2026-12-17T08:00:00Z") });
    await order(s.id, { email: "lerato@example.test", name: "Lerato Mokoena", total: 100000, status: "fulfilled", paidAt: new Date("2026-12-12T08:00:00Z") });
    // Not paid or cancelled: not counted.
    await order(s.id, { email: "lerato@example.test", name: "Lerato Mokoena", total: 50000, status: "pending_payment" });
    await order(s.id, { email: "cancel@example.test", name: "Cancel Me", total: 50000, status: "cancelled" });
    await order(s.id, { email: "sipho@example.test", name: "Sipho Ndlovu", total: 166000, paidAt: new Date("2026-12-16T08:00:00Z") });
    const rows = await storeCustomers(s);
    expect(rows.map((r) => [r.name, r.orders, r.spentCents])).toEqual([
      ["Lerato M.", 3, 294000],
      ["Sipho N.", 1, 166000],
      ["Zola D.", 0, 0],
      ["Pule S.", 0, 0],
    ]);
    expect(customerCells(rows[0])).toEqual({ orders: "3", spent: "R2,940", last: "17 Dec" });
    expect(customerCells(rows[2]).last).toBe("None yet");
    expect(rows[0].href).toMatch(new RegExp(`^/dashboard/${s.slug}/orders/CV-`));
    expect(rows[2].href).toBeNull();
    // Another store's shoppers never show.
    const other = await makeStore("cust-other");
    expect(await storeCustomers(other)).toEqual([]);
  });

  it("draws the list as a table on a computer and cards on a phone, for the owner only", async () => {
    const s = await makeStore("cust-page", { isDemo: true });
    await order(s.id, { email: "lerato@example.test", name: "Lerato Mokoena", total: 294000 });
    signIn(owner);
    const { view, fallback } = await showCustomers(s.slug);
    expect(screen.getByRole("heading", { level: 1, name: "Customers" })).toBeTruthy();
    expect(screen.getByText(CUSTOMER_WORDS.lead)).toBeTruthy();
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["Customer", "Orders", "Spent", "Last order"]);
    expect(within(table).getByRole("link", { name: "Lerato M." }).getAttribute("href")).toMatch(/\/orders\/CV-/);
    expect(within(table).getByText("R2,940")).toBeTruthy();
    const list = screen.getByRole("list", { name: "Customers" });
    expect(within(list).getByText("Spent")).toBeTruthy();
    expect(screen.getByText(CUSTOMER_WORDS.sampleNote)).toBeTruthy();
    // The side menu's Customers is the current page; on a phone it sits under More.
    expect(view.container.querySelector(`a[href="/dashboard/${s.slug}/customers"][aria-current="page"]`)).toBeTruthy();
    expect(view.container.querySelector(`a[href="/dashboard/${s.slug}/more"][aria-current="page"]`)).toBeTruthy();
    cleanup();
    render(fallback.fallback);
    expect(screen.getByRole("status").textContent).toBe("Loading your customers…");
    // Staff, and anyone else, never see a shopper's details.
    signIn(staff);
    expect(await nextError(CustomersPage({ params: p({ slug: s.slug }) }))).toMatch(/404|NOT_FOUND/);
  });

  it("draws No customers yet with Share your store, and a real store's note", async () => {
    const s = await makeStore("cust-none");
    signIn(owner);
    await showCustomers(s.slug);
    expect(screen.getByRole("heading", { level: 2, name: "No customers yet" })).toBeTruthy();
    expect(screen.getByText(CUSTOMER_WORDS.noneLead)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Share your store/ }).getAttribute("href")).toBe(`/dashboard/${s.slug}/share`);
    cleanup();
    await order(s.id, { email: "a@example.test", name: "Ayanda Khumalo", total: 42000 });
    await showCustomers(s.slug);
    expect(screen.getByText(CUSTOMER_WORDS.note)).toBeTruthy();
  });

  it("draws the loading rows", () => {
    const { container } = render(<CustomersLoading />);
    expect(container.querySelectorAll("li")).toHaveLength(5);
    expect(container.querySelectorAll("li span")).toHaveLength(20);
  });

  it("caps the list", async () => {
    expect(CUSTOMER_LIMIT).toBe(500);
    const s = await makeStore("cust-cap");
    const LIMIT = 3;
    for (let i = 0; i <= LIMIT; i++) await order(s.id, { email: `cap${i}@example.test`, name: `Cap ${i}`, total: 1000, paidAt: new Date(Date.UTC(2026, 11, 1 + i)) });
    const rows = await storeCustomers(s, LIMIT);
    expect(rows).toHaveLength(LIMIT);
    // The newest orders are kept; the oldest falls off.
    expect(rows.map((r) => r.name)).toEqual([shortName("Cap 3"), shortName("Cap 2"), shortName("Cap 1")]);
    expect(await storeCustomers(s)).toHaveLength(LIMIT + 1);
  });

  it("adds up to the Overview's figures for the same orders", async () => {
    const s = await makeStore("cust-overview");
    const at = new Date("2026-12-17T10:00:00Z");
    await order(s.id, { email: "a@example.test", name: "Ama Owusu", total: 120000, paidAt: new Date("2026-12-05T08:00:00Z") });
    await order(s.id, { email: "a@example.test", name: "Ama Owusu", total: 30000, status: "fulfilled", paidAt: new Date("2026-12-12T08:00:00Z") });
    await order(s.id, { email: "b@example.test", name: "Bongi Zulu", total: 45500, paidAt: new Date("2026-12-16T08:00:00Z") });
    await order(s.id, { email: "c@example.test", name: "Cleo N", total: 99900, status: "pending_payment" });
    await order(s.id, { email: "d@example.test", name: "Dee K", total: 77700, status: "cancelled" });
    const rows = await storeCustomers(s);
    const full = await prisma.store.findUniqueOrThrow({ where: { id: s.id }, include: { subscription: true } });
    const { inputs } = await loadFigures(full, at);
    const sales = [...inputs.sales.values()].reduce((t, d) => ({ cents: t.cents + d.cents, orders: t.orders + d.orders }), { cents: 0, orders: 0 });
    expect(rows.reduce((t, r) => t + r.orders, 0)).toBe(sales.orders);
    expect(rows.reduce((t, r) => t + r.spentCents, 0)).toBe(sales.cents);
    expect(sales).toEqual({ cents: 195500, orders: 3 });
  });
});

describe("the menu shows Customers to the owner only", () => {
  it("in the side menu, in drawn order, and first under More", () => {
    const store = { slug: "s", name: "S", isDemo: false } as Parameters<typeof storeFrame>[0];
    const own = storeFrame(store, { name: "A", role: "Store owner" }, "/dashboard/s", "Overview", { role: "owner" });
    expect(own.nav.map((l) => l.label)).toEqual(["Overview", "Products", "Orders", "Customers", "Settings"]);
    expect(own.phoneNav.map((l) => l.label)).toEqual(["Overview", "Products", "Orders", "More"]);
    const st = storeFrame(store, { name: "A", role: "Staff" }, "/dashboard/s", "Overview", { role: "staff" });
    expect(st.nav.map((l) => l.label)).not.toContain("Customers");
    expect(moreSections("s")[0].rows[0]).toEqual({ label: "Customers", href: "/dashboard/s/customers", icon: "group" });
  });
});

// ------------------------------------------------------------- visits --

const days = (counts: number[], month = "Dec"): DayCount[] =>
  counts.map((c, i) => ({ key: `2026-12-${String(i + 1).padStart(2, "0")}`, day: i + 1, label: `${i + 1} ${month}`, count: c }));
const DRAWN = [74, 83, 94, 89, 101, 108, 117, 111, 125, 134, 143, 139, 154, 168, 175, 191, 206];

describe("the visits chart, as FO-visits draws it", () => {
  it("scales to five round steps", () => {
    expect(scaleTop(206)).toEqual({ top: 250, step: 50 });
    expect(scaleTop(0)).toEqual({ top: 5, step: 1 });
    expect(scaleTop(3)).toEqual({ top: 3, step: 1 });
    expect(scaleTop(12)).toEqual({ top: 12, step: 3 });
    expect(scaleTop(1000)).toEqual({ top: 1000, step: 200 });
  });

  it("matches the drawing's numbers on a computer and a phone", () => {
    const d = drawVisits(days(DRAWN), DESK_BOX);
    expect(d.ticks.map((t) => [t.label, t.y.toFixed(1)])).toEqual([
      ["250", "16.0"],
      ["200", "58.8"],
      ["150", "101.6"],
      ["100", "144.4"],
      ["50", "187.2"],
      ["0", "230.0"],
    ]);
    expect(d.line.startsWith("M52.0,166.7 C73.1,164.1 94.2,161.8 115.2,159.0 C136.3,156.1 157.4,149.5 178.5,149.5 C199.6,149.5 220.7,153.8 241.8,153.8")).toBe(true);
    expect(d.line.endsWith("1064.0,53.7")).toBe(true);
    expect(d.area.endsWith("L1064.0,230.0 L52.0,230.0 Z")).toBe(true);
    expect(d.last).toEqual({ x: 1064, y: expect.closeTo(53.7, 1), label: "206" });
    expect(d.labels.map((l) => [l.text, l.x.toFixed(1), l.anchor])).toEqual([
      ["1 Dec", "52.0", "start"],
      ["8 Dec", "494.8", "middle"],
      ["15 Dec", "937.5", "middle"],
      ["17 Dec", "1064.0", "end"],
    ]);
    expect(d.points[0].title).toBe("1 Dec · 74");
    expect(d.step.toFixed(1)).toBe("63.3");
    const ph = drawVisits(days(DRAWN), PHONE_BOX);
    expect(ph.ticks.map((t) => t.y.toFixed(1))).toEqual(["16.0", "40.8", "65.6", "90.4", "115.2", "140.0"]);
    expect(ph.last.y.toFixed(1)).toBe("37.8");
    expect(ph.labels.map((l) => l.x.toFixed(1))).toEqual(["52.0", "161.4", "270.8", "302.0"]);
  });

  it("keeps today's label clear, and draws a month's first day alone", () => {
    const d = drawVisits(days(Array(16).fill(1)), DESK_BOX);
    expect(d.labels.map((l) => l.text)).toEqual(["1 Dec", "8 Dec", "16 Dec"]);
    const one = drawVisits(days([4]), DESK_BOX);
    expect(one.labels).toEqual([{ x: 1064, text: "1 Dec", anchor: "end" }]);
    expect(one.line).toBe("M1064.0,16.0");
  });

  it("words the kick and the change on last month", () => {
    expect(visitsKick({ days: days(DRAWN), monthName: "December" })).toBe("Store visits · 1 to 17 December");
    expect(visitsKick({ days: days([1]), monthName: "December" })).toBe("Store visits · 1 December");
    expect(changeTag({ change: { up: true, percent: 18 }, same: false, lastMonthName: "November" })).toEqual({ text: "18% on November", icon: "arrow_upward" });
    expect(changeTag({ change: { up: false, percent: 5 }, same: false, lastMonthName: "November" })).toEqual({ text: "5% on November", icon: "arrow_downward" });
    expect(changeTag({ change: null, same: true, lastMonthName: "November" })).toEqual({ text: "Same as November", icon: null });
    expect(changeTag({ change: null, same: false, lastMonthName: "November" })).toBeNull();
  });
});

describe("Store visits (FO-visits)", () => {
  async function seed(storeId: string) {
    const dayRow = (d: string, count: number) => prisma.storeVisitDay.create({ data: { storeId, day: new Date(`${d}T00:00:00Z`), count } });
    const src = (d: string, source: string, count: number) => prisma.storeVisitSource.create({ data: { storeId, day: new Date(`${d}T00:00:00Z`), source, count } });
    await dayRow("2026-12-01", 10);
    await dayRow("2026-12-17", 49);
    await dayRow("2026-12-18", 999); // after today: not counted
    await dayRow("2026-11-17", 50);
    await dayRow("2026-11-18", 500); // after the same days of last month
    await src("2026-12-01", "whatsapp", 41);
    await src("2026-12-17", "instagram", 27);
    await src("2026-12-17", "direct", 18);
    await src("2026-12-17", "facebook", 9);
    await src("2026-12-17", "google", 5);
    const prods = await Promise.all(
      ["Shadow Hoodie", "Meridian Tee", "Shell Jacket", "Cargo Pant", "Grid Beanie", "Sixth"].map((name, i) =>
        prisma.storeProduct.create({ data: { storeId, name, slug: `v-${i}`, priceCents: [185000, 69000, 229000, 149000, 39000, 100][i] } }),
      ),
    );
    const views = [486, 402, 311, 240, 158, 1];
    for (let i = 0; i < prods.length; i++) await prisma.storeProductViewDay.create({ data: { storeId, productId: prods[i].id, day: new Date("2026-12-10T00:00:00Z"), count: views[i] } });
  }
  const NOW = new Date("2026-12-17T10:00:00Z");

  it("adds up this month's days, compares with the same days of last month, and splits sources and products", async () => {
    const s = await makeStore("visits-data");
    await seed(s.id);
    const v = await visitsPage(s.id, NOW);
    expect(v.any).toBe(true);
    expect(v.days).toHaveLength(17);
    expect(v.total).toBe(59);
    expect(v.change).toEqual({ up: true, percent: 18 });
    expect(v.sources.map((b) => [b.label, b.detail, b.count, b.width])).toEqual([
      ["WhatsApp", "41%", 41, 41],
      ["Instagram", "27%", 27, 27],
      ["Typed in or saved", "18%", 18, 18],
      ["Facebook", "9%", 9, 9],
      ["Google", "5%", 5, 5],
    ]);
    expect(v.shared).toBe(77);
    // Shared links are WhatsApp + Instagram + Facebook.
    const by = (l: string) => v.sources.find((b) => b.label === l)?.count ?? 0;
    expect(v.shared).toBe(by("WhatsApp") + by("Instagram") + by("Facebook"));
    expect(v.products.map((b) => [b.label, b.detail, b.count, b.width])).toEqual([
      ["Shadow Hoodie", "R1,850", 486, 100],
      ["Meridian Tee", "R690", 402, 83],
      ["Shell Jacket", "R2,290", 311, 64],
      ["Cargo Pant", "R1,490", 240, 49],
      ["Grid Beanie", "R390", 158, 33],
    ]);
    expect(v.productViews).toBe(1598);
    expect(v.monthName).toBe("December");
    expect(v.lastMonthName).toBe("November");
    // A shorter last month stops at its own last day (31 March against February).
    const march = await visitsPage(s.id, new Date("2027-03-31T10:00:00Z"));
    expect(march.days).toHaveLength(31);
    expect(march.lastMonthName).toBe("February");
    // January compares with December.
    expect((await visitsPage(s.id, new Date("2027-01-05T10:00:00Z"))).lastMonthName).toBe("December");
  });

  it("draws the page at both widths, for the owner only", async () => {
    const s = await makeStore("visits-page");
    await seed(s.id);
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    signIn(owner);
    try {
      const view = render(await VisitsPage({ params: p({ slug: s.slug }) }));
      expect(screen.getByRole("heading", { level: 1, name: "Store visits" })).toBeTruthy();
      expect(screen.getByText("How many people opened your store, and how they found it.")).toBeTruthy();
      expect(screen.getAllByText("Store visits · 1 to 17 December").length).toBeGreaterThan(0);
      expect(screen.getByText("18% on November")).toBeTruthy();
      expect(screen.getAllByRole("img", { name: "Store visits each day from 1 to 17 December, 59 in total" })).toHaveLength(2);
      expect(screen.getByRole("heading", { name: "Where visits came from" })).toBeTruthy();
      expect(screen.getByText("Visits from shared links")).toBeTruthy();
      expect(screen.getByText("Product views in December")).toBeTruthy();
      expect(screen.getByText("· R1,850")).toBeTruthy();
      expect(screen.getByRole("heading", { name: "Get more visits" })).toBeTruthy();
      expect(screen.getByText("1,598")).toBeTruthy();
      expect(view.container.querySelector('[style*="width: 41%"]')).toBeTruthy();
      // The side menu marks Overview; the header reads Overview / Store visits.
      expect(view.container.querySelector(`a[href="/dashboard/${s.slug}"][aria-current="page"]`)).toBeTruthy();
      expect(screen.getAllByText("Overview / Store visits").length).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
    signIn(staff);
    expect(await nextError(VisitsPage({ params: p({ slug: s.slug }) }))).toMatch(/404|NOT_FOUND/);
  });

  it("draws No visits yet before the first visit", async () => {
    const s = await makeStore("visits-none");
    signIn(owner);
    render(await VisitsPage({ params: p({ slug: s.slug }) }));
    expect(screen.getByRole("heading", { level: 2, name: "No visits yet" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "View your store" }).getAttribute("href")).toBe(`/${s.slug}`);
    expect(screen.getByRole("link", { name: /Share your store/ }).getAttribute("href")).toBe(`/dashboard/${s.slug}/share`);
  });

  it("counts on the page match the visits counted", async () => {
    const s = await makeStore("visits-real");
    const now = new Date();
    for (let i = 0; i < 3; i++) await countVisit(s.id, `198.51.100.${150 + i}`, CHROME, now, i === 0 ? "google" : "direct");
    const v = await visitsPage(s.id, now);
    expect(v.total).toBe(3);
    expect(v.sources.reduce((n, b) => n + b.count, 0)).toBe(3);
    expect(v.change).toBeNull();
    expect(changeTag(v)).toBeNull();
  });
});
