// Build plan step 3: what the owner frame's search box and bell open
// (designs TH-overview-search, TH-overview-alerts and their phone versions),
// against the test database: who may open them, the words and values the
// drawings show, that search stays inside the owner's own store, and the
// alerts made from real data.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
const jar = new Map<string, { value: string; opts: Record<string, unknown> }>();
vi.mock("@/lib/kgosi-auth", async (orig) => {
  const real = await orig<typeof import("@/lib/kgosi-auth")>();
  return { auth: { ...real.auth, api: { ...real.auth.api, getSession: vi.fn(async () => session.current) } } };
});
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)!.value } : undefined),
    set: (name: string, value: string, opts: Record<string, unknown>) => jar.set(name, { value, opts }),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/dashboard",
}));

import { prisma } from "@/lib/db";
import SearchPage from "@/app/dashboard/[slug]/search/page";
import AlertsPage from "@/app/dashboard/[slug]/alerts/page";
import { markAllReadAction } from "@/app/dashboard/[slug]/alerts/actions";
import { ALERTS_COOKIE, alertWhen, groupAlerts, monthStart, parseSeen, providerName, shortName, storeAlerts } from "@/lib/dashboard/alerts";
import { MAX_QUERY, cleanKind, cleanQuery, linesText, searchStore, stockText } from "@/lib/dashboard/search";
import { storeFrame } from "@/lib/dashboard/frame";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const userIds: string[] = [];
const storeIds: string[] = [];
const DAY = 86_400_000;

async function makeUser(tag: string) {
  const id = `sa-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" };
}

async function makeStore(owner: string, opts: { linked?: boolean; trialDays?: number; role?: string } = {}) {
  const slug = `sa-${SUFFIX}-${storeIds.length}`;
  const store = await prisma.store.create({
    data: {
      slug,
      name: "Kgosi demo: Grocery",
      ...(opts.linked ? { payfastMerchantId: "10000100", payfastMerchantKey: "46f0cd694581a" } : {}),
      members: { create: { userId: owner, role: opts.role ?? "owner" } },
      subscription: {
        create: {
          plan: "middle",
          status: "trialing",
          amountCents: 103500,
          trialEndsAt: new Date(Date.now() + (opts.trialDays ?? 14) * DAY),
          cardAddedAt: new Date(),
        },
      },
    },
  });
  storeIds.push(store.id);
  return store;
}

async function fill(storeId: string, tag: string) {
  const fruit = await prisma.storeProduct.create({ data: { storeId, slug: `fruit-${tag}`, name: "Seasonal fruit box", priceCents: 28000, stock: 2 } });
  await prisma.storeProduct.create({ data: { storeId, slug: `dried-${tag}`, name: "Dried fruit mix", priceCents: 9500, stock: 40, sortOrder: 1 } });
  await prisma.storeProduct.create({ data: { storeId, slug: `bread-${tag}`, name: "Rye bread", priceCents: 4000, stock: 0, sortOrder: 2 } });
  const paid = await prisma.storeOrder.create({
    data: {
      reference: `KS-1052-${tag}`,
      storeId,
      status: "paid",
      email: `lerato-${tag}@example.test`,
      name: "Lerato Mokoena",
      subtotalCents: 78000,
      totalCents: 78000,
      paidAt: new Date(Date.now() - 3 * DAY),
      createdAt: new Date(Date.now() - 3 * DAY),
      lines: {
        create: [
          { name: "Seasonal fruit box", unitCents: 28000, qty: 1 },
          { name: "Rye bread", unitCents: 4000, qty: 1 },
          { name: "Milk", unitCents: 2000, qty: 1 },
          { name: "Eggs", unitCents: 4000, qty: 1 },
        ],
      },
    },
  });
  const waiting = await prisma.storeOrder.create({
    data: {
      reference: `KS-1053-${tag}`,
      storeId,
      status: "pending_payment",
      email: `sipho-${tag}@example.test`,
      name: "Sipho",
      subtotalCents: 4000,
      totalCents: 4000,
      lines: { create: [{ name: "Rye bread", unitCents: 4000, qty: 1 }] },
    },
  });
  return { fruit, paid, waiting };
}

const signIn = (u: { id: string; email: string; name: string; role: string } | null) => {
  session.current = u ? { user: u } : null;
};
const html = async (el: Promise<unknown>) => renderToStaticMarkup((await el) as ReactElement);
const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
const outcome = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return "done";
  } catch (e) {
    return (e as Error).message;
  }
};
const args = (slug: string, sp: Record<string, string | string[]> = {}) => ({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(sp) });

beforeEach(() => {
  signIn(null);
  jar.clear();
});
afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("the frame's search box and bell", () => {
  it("open the search and alerts pages on every owner page (TH-overview)", () => {
    const frame = storeFrame({ slug: "grocery", name: "Kgosi demo: Grocery", isDemo: true, colorPrimary: "#1F4D3A", colorAccent: "#B8954F", colorBackground: "#F3EEE4" }, { name: "Amahle", role: "Store owner" }, "/dashboard/grocery", "Overview");
    expect(frame.search).toEqual({ action: "/dashboard/grocery/search", label: "Search products, orders and customers", value: undefined, maxLength: MAX_QUERY });
    expect(frame.alerts).toEqual({ href: "/dashboard/grocery/alerts", count: 0, current: undefined });
    const on = storeFrame({ slug: "grocery", name: "G", isDemo: false, colorPrimary: "#1F4D3A", colorAccent: "#B8954F", colorBackground: "#F3EEE4" }, { name: "A", role: "r" }, "", "Alerts", { newAlerts: 3, onAlerts: true, query: "fruit" });
    expect(on.alerts).toEqual({ href: "/dashboard/grocery/alerts", count: 3, current: true });
    expect(on.search?.value).toBe("fruit");
  });

  it("are not in the Kgosi CRM frame", () => {
    const crm = readFileSync(path.join(process.cwd(), "lib/dashboard/frame.ts"), "utf8");
    expect(crm).toContain("`${base}/search`");
    const crmFiles = readFileSync(path.join(process.cwd(), "lib/crm/ui.ts"), "utf8");
    expect(crmFiles).not.toMatch(/search:|alerts:/);
  });
});

describe("search words", () => {
  it("trims, joins spaces, drops control characters and caps the length", () => {
    expect(cleanQuery("  fruit   box \n")).toBe("fruit box");
    expect(cleanQuery(["a\u0000b", "x"])).toBe("a b");
    expect(cleanQuery(undefined)).toBe("");
    expect(cleanQuery("x".repeat(500))).toHaveLength(MAX_QUERY);
    expect(cleanKind("orders")).toBe("orders");
    expect(cleanKind(["customers"])).toBe("customers");
    expect(cleanKind("users")).toBeNull();
    expect(stockText(2)).toBe("2 left");
    expect(stockText(40)).toBe("In stock");
    expect(stockText(0)).toBe("Sold out");
    expect(linesText([])).toBe("");
    expect(linesText([{ name: "Milk" }])).toBe("Milk");
    expect(linesText([{ name: "A" }, { name: "B" }, { name: "C" }])).toBe("A and 2 more");
    expect(shortName("Lerato Mokoena")).toBe("Lerato M.");
    expect(shortName("Sipho")).toBe("Sipho");
    expect(shortName("  ")).toBe("");
  });
});

describe("Search results (TH-overview-search)", () => {
  it("lists this store's products, orders and customers, word for word", async () => {
    const u = await makeUser("search");
    const store = await makeStore(u.id, { linked: true });
    const { fruit, paid } = await fill(store.id, `s${SUFFIX}`);
    signIn(u);
    const markup = await html(SearchPage(args(store.slug, { q: "fruit" })));
    const t = text(markup);
    expect(t).toContain("Search Results for “fruit” 3 results in Kgosi demo: Grocery.");
    expect(t).toContain("All 3 Products 2 Orders 1 Customers 0");
    expect(t).toContain("Products 2 inventory_2 Seasonal fruit box R280 · 2 left inventory_2 Dried fruit mix R95 · In stock");
    expect(t).toContain(`Orders 1 receipt_long ${paid.reference} · Lerato M. Seasonal fruit box and 3 more · R780 payments Paid`);
    expect(t).toContain("Customers 0 No customers match “fruit”. Search by name or email.");
    expect(markup).toContain(`href="/dashboard/${store.slug}/products/${fruit.id}"`);
    expect(markup).toContain(`href="/dashboard/${store.slug}/orders/${paid.reference}"`);
    // The box keeps the words; the filter links work without scripts.
    expect(markup).toContain('value="fruit"');
    expect(markup).toContain(`maxLength="${MAX_QUERY}"`);
    expect(markup).toContain(`href="/dashboard/${store.slug}/search?q=fruit&amp;show=products"`);
    expect(markup).toMatch(/aria-current="true"[^>]*>All 3</);
    // Kicker in the top bar.
    expect(markup).toContain(">Search</span>");

    const only = text(await html(SearchPage(args(store.slug, { q: "fruit", show: "orders" }))));
    expect(only).not.toContain("Seasonal fruit box R280");
    expect(only).toContain("Orders 1");

    const people = text(await html(SearchPage(args(store.slug, { q: "lerato" }))));
    expect(people).toContain(`Customers 1 group Lerato Mokoena lerato-s${SUFFIX}@example.test`);
    expect(people).toContain("Products 0 No products match “lerato”. Search by name.");

    const none = text(await html(SearchPage(args(store.slug, { q: "zzqx" }))));
    expect(none).toContain("0 results in Kgosi demo: Grocery.");
    expect(none).toContain("Orders 0 No orders match “zzqx”. Search by order number, name or email.");

    const one = text(await html(SearchPage(args(store.slug, { q: "dried" }))));
    expect(one).toContain("1 result in Kgosi demo: Grocery.");
  });

  it("with no words shows a search box for a phone", async () => {
    const u = await makeUser("empty");
    const store = await makeStore(u.id, { linked: true });
    signIn(u);
    const markup = await html(SearchPage(args(store.slug)));
    expect(text(markup)).toContain("Search Search Search products, orders and customers in Kgosi demo: Grocery.");
    expect(markup.match(/role="search"/g)?.length).toBe(2);
  });

  it("never finds another store's things, and treats the words as text", async () => {
    const a = await makeUser("mine");
    const b = await makeUser("theirs");
    const mine = await makeStore(a.id, { linked: true });
    const theirs = await makeStore(b.id, { linked: true });
    await fill(theirs.id, `t${SUFFIX}`);
    expect(await searchStore(mine, "fruit")).toEqual({ query: "fruit", products: [], orders: [], customers: [] });
    expect((await searchStore(mine, "%' OR 1=1 --")).products).toEqual([]);
    expect((await searchStore(mine, "")).orders).toEqual([]);
  });

  it("is for the store's owner only", async () => {
    const owner = await makeUser("own");
    const staff = await makeUser("staff");
    const store = await makeStore(owner.id);
    await prisma.storeMember.create({ data: { storeId: store.id, userId: staff.id, role: "staff" } });
    expect(await outcome(() => SearchPage(args(store.slug, { q: "x" })))).toMatch(/^REDIRECT/);
    signIn(staff);
    expect(await outcome(() => SearchPage(args(store.slug, { q: "x" })))).toBe("NOT_FOUND");
    expect(await outcome(() => AlertsPage(args(store.slug)))).toBe("NOT_FOUND");
    expect(await outcome(() => markAllReadAction(store.slug))).toBe("NOT_FOUND");
    const stranger = await makeUser("stranger");
    signIn(stranger);
    expect(await outcome(() => AlertsPage(args(store.slug)))).toBe("NOT_FOUND");
    expect(await outcome(() => markAllReadAction("../x"))).toBe("NOT_FOUND");
  });
});

describe("Alerts (TH-overview-alerts)", () => {
  it("shows real alerts, new ones with a dot, word for word", async () => {
    const u = await makeUser("alerts");
    const store = await makeStore(u.id, { trialDays: 3 });
    const { fruit, paid, waiting } = await fill(store.id, `a${SUFFIX}`);
    signIn(u);
    const markup = await html(AlertsPage(args(store.slug)));
    const t = text(markup);
    expect(t).toContain("Alerts Alerts What happened in your store, newest first. done_all Mark all as read");
    expect(t).toContain(`receipt_long New order ${waiting.reference} Waiting for PayFast to confirm payment · today,`);
    expect(t).toContain("inventory Seasonal fruit box is running low 2 left · today,");
    expect(t).toContain(`payments ${paid.reference} is paid Lerato M. paid R780 ·`);
    expect(t).toContain("link PayFast isn’t linked yet Shoppers can’t pay you until it is · today,");
    expect(t).toMatch(/event Your free trial ends on \d{1,2} \w+ Your card is charged R1,035 unless you cancel ·/);
    expect(t).toContain("New 5");
    expect(t).not.toContain("Earlier this month");
    expect(markup.match(/aria-label="New"/g)?.length).toBe(5);
    expect(markup).toContain(`href="/dashboard/${store.slug}/orders/${waiting.reference}"`);
    expect(markup).toContain(`href="/dashboard/${store.slug}/products/${fruit.id}"`);
    expect(markup).toContain(`href="/dashboard/${store.slug}/settings"`);
    expect(markup).toContain(`href="/dashboard/${store.slug}/settings/plan"`);
    // The bell: the current page, with its dot and count.
    expect(markup).toMatch(/aria-label="Alerts, 5 new" aria-current="page"/);

    // Mark all as read: a cookie for this store only, then all are read.
    expect(await outcome(() => markAllReadAction(store.slug))).toBe(`REDIRECT /dashboard/${store.slug}/alerts`);
    const set = jar.get(ALERTS_COOKIE)!;
    expect(set.opts).toMatchObject({ path: `/dashboard/${store.slug}`, httpOnly: true, sameSite: "lax" });
    const after = text(await html(AlertsPage(args(store.slug))));
    expect(after).toContain("New 0 Nothing new.");
    expect(after).toContain("Earlier this month 5");
  });

  it("leaves out what isn't true: linked payments, a long trial, plenty of stock", async () => {
    const u = await makeUser("quiet");
    const store = await makeStore(u.id, { linked: true, trialDays: 20 });
    expect(await storeAlerts({ ...store, subscription: await prisma.storeSubscription.findUnique({ where: { storeId: store.id } }) })).toEqual([]);
    const paystack = { ...store, payfastMerchantId: null, payfastMerchantKey: null, paymentProvider: "paystack", subscription: null };
    expect((await storeAlerts(paystack)).map((a) => a.title)).toEqual(["Paystack isn’t linked yet"]);
    expect(providerName("payfast")).toBe("PayFast");
  });
});

describe("alert times and read state", () => {
  const now = new Date("2026-12-17T10:00:00Z"); // 12:00 in South Africa
  it("say today, yesterday or the day, in South Africa's time", () => {
    expect(alertWhen(new Date("2026-12-17T07:12:00Z"), now)).toBe("today, 09:12");
    expect(alertWhen(new Date("2026-12-16T07:12:00Z"), now)).toBe("yesterday");
    expect(alertWhen(new Date("2026-12-15T07:12:00Z"), now)).toBe("15 Dec");
    expect(monthStart(now).toISOString()).toBe("2026-11-30T22:00:00.000Z");
  });
  it("keeps only a plain time in the cookie", () => {
    expect(parseSeen("1700000000000")?.getTime()).toBe(1700000000000);
    expect(parseSeen("abc")).toBeNull();
    expect(parseSeen(undefined)).toBeNull();
    const a = { key: "k", icon: "link" as const, title: "t", detail: "d", href: "/", at: new Date("2026-12-17T07:00:00Z") };
    expect(groupAlerts([a], new Date("2026-12-17T08:00:00Z"), now).earlier).toHaveLength(1);
    expect(groupAlerts([a], null, now).fresh).toHaveLength(1);
  });
});

describe("the lists' styles (TH-overview-search, TH-overview-alerts)", () => {
  const css = readFileSync(path.join(process.cwd(), "components/owner/ResultList.module.css"), "utf8");
  it("copies the drawn sizes for a phone and a computer", () => {
    expect(css).toContain(".title { margin: 0; font: 400 36px/1.05 var(--font-display); color: #1E2A24; }");
    expect(css).toMatch(/@media \(min-width: 800px\)[^]*\.title \{ font: 400 48px\/1 var\(--font-display\); \}/);
    expect(css).toContain(".h2 { margin: 0; font: 400 22px/1.1 var(--font-display); color: #1E2A24; }");
    expect(css).toContain(".h2 { font: 400 26px/1.1 var(--font-display); }");
    expect(css).toMatch(/\.row \{[^}]*min-height: 52px;[^}]*border-top: 1px solid #DDD2BE;/);
    expect(css).toMatch(/\.newDot \{ width: 8px; height: 8px; border-radius: 50%; background: #8C2F23;/);
    expect(css).toMatch(/\.filter \{[^}]*min-height: 36px;[^}]*border: 1px solid #CBBC9E;[^}]*font: 500 13px var\(--font-sans\);/);
  });
  it("keeps classed links from the site-wide hover underline, with the drawn hover colour", () => {
    expect(css).toContain(".link:hover { color: #163A2B; text-decoration: none; }");
    expect(css).toContain(".filter:hover { text-decoration: none; }");
  });
});
