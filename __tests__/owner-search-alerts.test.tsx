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
import { MAX_QUERY, RAW_QUERY_CAP, likeText, cleanKind, cleanQuery, linesText, orderTag, searchStore, stockText } from "@/lib/dashboard/search";
import { OWNER_LOW_STOCK_AT } from "@/lib/dashboard/stock";
import { storeFrame } from "@/lib/dashboard/frame";
import { readdirSync, statSync } from "node:fs";
import { TRIAL_ALERT_DAYS } from "@/lib/dashboard/alerts";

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
      paidAt: new Date(Date.now() - 60_000),
      createdAt: new Date(Date.now() - 60_000),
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
    const frame = storeFrame({ slug: "grocery", name: "Kgosi demo: Grocery", isDemo: true, colorPrimary: "#1F4D3A", colorAccent: "#B8954F", colorBackground: "#F3EEE4" }, { name: "Amahle", role: "Store owner" }, "/dashboard/grocery", "Overview", { role: "owner" });
    expect(frame.search).toEqual({ action: "/dashboard/grocery/search", label: "Search products, orders and customers", value: undefined, maxLength: MAX_QUERY });
    expect(frame.alerts).toEqual({ href: "/dashboard/grocery/alerts", count: 0, current: undefined });
    const on = storeFrame({ slug: "grocery", name: "G", isDemo: false, colorPrimary: "#1F4D3A", colorAccent: "#B8954F", colorBackground: "#F3EEE4" }, { name: "A", role: "r" }, "", "Alerts", { role: "owner", newAlerts: 3, onAlerts: true, query: "fruit" });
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
    expect(stockText(0)).toBe("");
    expect(OWNER_LOW_STOCK_AT).toBe(3);
    expect(stockText(3)).toBe("3 left");
    expect(stockText(4)).toBe("In stock");
    expect(orderTag("paid")).toEqual({ label: "Paid", icon: "payments", tone: "solid" });
    expect(orderTag("fulfilled")).toEqual({ label: "Sent", icon: "local_shipping", tone: "solid" });
    expect(orderTag("pending_payment")).toEqual({ label: "Waiting for payment", icon: "schedule", tone: "soft" });
    expect(orderTag("failed")).toEqual({ label: "Payment failed", icon: "error", tone: "danger" });
    expect(orderTag("cancelled")).toEqual({ label: "Cancelled", icon: "cancel", tone: "line" });
    const now = new Date("2026-12-28T12:00:00Z");
    const hours = (h: number) => new Date(now.getTime() - h * 3600_000);
    expect(orderTag("pending_payment", hours(47.9), now).label).toBe("Waiting for payment");
    expect(orderTag("pending_payment", hours(48), now)).toEqual({ label: "Not paid", icon: "schedule", tone: "soft" });
    expect(orderTag("failed", hours(72), now).label).toBe("Payment failed");
    expect(orderTag("odd")).toEqual({ label: "odd", tone: "soft" });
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
    expect(people).toContain(`Customers 1 person Lerato Mokoena lerato-s${SUFFIX}@example.test`);
    expect(people).toContain("Products 0 No products match “lerato”. Orders");

    const none = text(await html(SearchPage(args(store.slug, { q: "zzqx" }))));
    expect(none).toContain("Results for “zzqx” No results in Kgosi demo: Grocery.");
    expect(none).toContain("All 0 Products 0 Orders 0 Customers 0");
    expect(none).toContain("Orders 0 No orders match “zzqx”. Customers");
    expect(none).toContain("Customers 0 No customers match “zzqx”. Search by name or email.");

    // TH-overview-search-more: Sold out and the other order tags.
    const bread = text(await html(SearchPage(args(store.slug, { q: "rye" }))));
    expect(bread).toContain("inventory_2 Rye bread R40 block Sold out");
    expect(bread).toContain(`receipt_long KS-1053-s${SUFFIX} · Sipho Rye bread · R40 schedule Waiting for payment`);
    await prisma.storeOrder.update({ where: { id: paid.id }, data: { status: "fulfilled" } });
    const sentMarkup = await html(SearchPage(args(store.slug, { q: "fruit", show: "orders" })));
    expect(text(sentMarkup)).toContain("R780 local_shipping Sent");

    // TH-overview-search-tags: Payment failed, Cancelled and Not paid.
    await prisma.storeOrder.update({ where: { id: paid.id }, data: { status: "failed" } });
    const failed = await html(SearchPage(args(store.slug, { q: "fruit", show: "orders" })));
    expect(text(failed)).toContain("R780 error Payment failed");
    expect(failed).toMatch(/class="[^"]*tagDanger[^"]*"/);
    await prisma.storeOrder.update({ where: { id: paid.id }, data: { status: "cancelled" } });
    const cancelled = await html(SearchPage(args(store.slug, { q: "fruit", show: "orders" })));
    expect(text(cancelled)).toContain("R780 cancel Cancelled");
    expect(cancelled).toMatch(/class="[^"]*tagLine[^"]*"/);
    await prisma.storeOrder.update({ where: { id: paid.id }, data: { status: "pending_payment", createdAt: new Date(Date.now() - 49 * 3600_000) } });
    expect(text(await html(SearchPage(args(store.slug, { q: "fruit", show: "orders" }))))).toContain("R780 schedule Not paid");
    // The phone page box sits under the heading, holding the words.
    expect(text(sentMarkup)).toContain("Results for “fruit” 3 results in Kgosi demo: Grocery. search All 3");

    const one = text(await html(SearchPage(args(store.slug, { q: "dried" }))));
    expect(one).toContain("1 result in Kgosi demo: Grocery.");
  });

  it("with no words shows the hint, and a search box for a phone", async () => {
    const u = await makeUser("empty");
    const store = await makeStore(u.id, { linked: true });
    signIn(u);
    const markup = await html(SearchPage(args(store.slug)));
    expect(text(markup)).toContain("Search Search Find products, orders and customers in Kgosi demo: Grocery.");
    expect(text(markup)).toContain("Type a product name, an order number like KS-1052, or a shopper’s name or email.");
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
    expect(t).toContain("link Payments aren’t linked yet Link Paystack or PayFast so shoppers can pay you · today,");
    expect(t).toMatch(/event Your free trial ends on \d{1,2} \w+ Your card is charged R1,035 unless you cancel ·/);
    expect(t).toContain("New 5");
    expect(t).not.toContain("Earlier this month");
    expect(markup.match(/aria-label="New"/g)?.length).toBe(5);
    expect(markup).toContain(`href="/dashboard/${store.slug}/orders/${waiting.reference}"`);
    expect(markup).toContain(`href="/dashboard/${store.slug}/products/${fruit.id}"`);
    // "Payments aren’t linked yet" opens the Payments tab (FC-*), not the Settings front page.
    expect(markup).toContain(`href="/dashboard/${store.slug}/settings/payments"`);
    expect(markup).toContain(`href="/dashboard/${store.slug}/settings/plan"`);
    // The bell: the current page, with its dot and count.
    expect(markup).toMatch(/aria-label="Alerts, 5 new" aria-current="page"/);

    // Mark all as read: a cookie for this store only, then all are read.
    expect(await outcome(() => markAllReadAction(store.slug))).toBe(`REDIRECT /dashboard/${store.slug}/alerts`);
    const set = jar.get(ALERTS_COOKIE)!;
    expect(set.opts).toMatchObject({ path: `/dashboard/${store.slug}`, httpOnly: true, sameSite: "lax" });
    const after = text(await html(AlertsPage(args(store.slug))));
    expect(after).toContain("What happened in your store, newest first. notifications Nothing new. Earlier this month");
    expect(after).not.toContain("Mark all as read");
    expect(after).toContain("Earlier this month 5");
  });

  it("drops an order unpaid after 48 hours from the bell, as from Needs you today (approved 28 Dec)", async () => {
    const u = await makeUser("unpaid48");
    const store = await makeStore(u.id, { linked: true, trialDays: 20 });
    const { waiting } = await fill(store.id, `u${SUFFIX}`);
    const now = new Date();
    const at = (h: number) => prisma.storeOrder.update({ where: { id: waiting.id }, data: { createdAt: new Date(now.getTime() - h * 3600_000) } });
    const keys = async () => (await storeAlerts({ ...store, subscription: null }, now)).map((a) => a.key);
    await at(47.9);
    // Before 48 hours it stays (if still this month in South Africa).
    if (new Date(now.getTime() - 47.9 * 3600_000) >= monthStart(now)) expect(await keys()).toContain(`waiting:${waiting.reference}`);
    await at(48.1);
    expect(await keys()).not.toContain(`waiting:${waiting.reference}`);
  });

  it("leaves out what isn't true: linked payments, a long trial, plenty of stock", async () => {
    const u = await makeUser("quiet");
    const store = await makeStore(u.id, { linked: true, trialDays: 20 });
    expect(await storeAlerts({ ...store, subscription: await prisma.storeSubscription.findUnique({ where: { storeId: store.id } }) })).toEqual([]);
    const paystack = { ...store, payfastMerchantId: null, payfastMerchantKey: null, paymentProvider: "paystack", subscription: null };
    expect((await storeAlerts(paystack)).map((a) => a.title)).toEqual(["Payments aren’t linked yet"]);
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

// ------------------------------------------------ the review's items (fixes) --

const colours = { colorPrimary: "#1F4D3A", colorAccent: "#B8954F", colorBackground: "#F3EEE4" };

describe("the bell on every owner page", () => {
  const pages: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx?$/.test(name)) pages.push(full);
    }
  };
  walk(path.join(process.cwd(), "app/dashboard/[slug]"));
  it("every page using storeFrame passes the owner's role and the new-alert count", () => {
    const users = pages.filter((f) => readFileSync(f, "utf8").includes("storeFrame("));
    expect(users.length).toBeGreaterThanOrEqual(7);
    for (const f of users) {
      const src = readFileSync(f, "utf8");
      const calls = src.split("storeFrame(").slice(1);
      for (const call of calls) {
        const head = call.slice(0, 400);
        expect(head, f).toMatch(/\brole\b[,:]/);
        expect(head, f).toMatch(/newAlerts/);
      }
    }
    const overview = readFileSync(path.join(process.cwd(), "app/dashboard/[slug]/page.tsx"), "utf8");
    expect(overview).toContain("newAlerts={await newAlertCount(store)}");
  });

  it("shows the search and bell to owners only", () => {
    const s = { slug: "g", name: "G", isDemo: false, ...colours };
    for (const role of ["staff", undefined] as const) {
      const f = storeFrame(s, { name: "A", role: "r" }, "", "Overview", { role, newAlerts: 2 });
      expect(f.search).toBeUndefined();
      expect(f.alerts).toBeUndefined();
    }
    expect(storeFrame(s, { name: "A", role: "r" }, "", "Overview", { role: "owner" }).alerts).toBeDefined();
  });
});

describe("search, as the review asked", () => {
  it("escapes LIKE's own characters so _ and % match only themselves", async () => {
    expect(likeText("a_b%c\\d")).toBe("a\\_b\\%c\\\\d");
    const u = await makeUser("like");
    const store = await makeStore(u.id, { linked: true });
    await prisma.storeProduct.create({ data: { storeId: store.id, slug: `ab-${SUFFIX}`, name: "Box ab", priceCents: 100, stock: 9 } });
    await prisma.storeProduct.create({ data: { storeId: store.id, slug: `us-${SUFFIX}`, name: "Box a_b", priceCents: 100, stock: 9 } });
    await prisma.storeProduct.create({ data: { storeId: store.id, slug: `pc-${SUFFIX}`, name: "Half 50% off", priceCents: 100, stock: 9 } });
    expect((await searchStore(store, "a_b")).products.map((p) => p.title)).toEqual(["Box a_b"]);
    expect((await searchStore(store, "_")).products.map((p) => p.title)).toEqual(["Box a_b"]);
    expect((await searchStore(store, "%")).products.map((p) => p.title)).toEqual(["Half 50% off"]);
    expect((await searchStore(store, "\\")).products).toEqual([]);
  });

  it("groups customers by email without case", async () => {
    const u = await makeUser("case");
    const store = await makeStore(u.id, { linked: true });
    for (const [i, email] of [`Thandi-${SUFFIX}@Example.test`, `thandi-${SUFFIX}@example.test`].entries()) {
      await prisma.storeOrder.create({
        data: { reference: `KC-${i}-${SUFFIX}`, storeId: store.id, status: "paid", email, name: "Thandi Zulu", subtotalCents: 100, totalCents: 100 },
      });
    }
    expect((await searchStore(store, "thandi")).customers).toHaveLength(1);
  });

  it("cuts the raw words to 1000 characters before anything else", () => {
    expect(RAW_QUERY_CAP).toBe(1000);
    // Spaces past the cap would join "a" and "b" if the raw text weren't cut first.
    expect(cleanQuery(`a${" ".repeat(RAW_QUERY_CAP)}b`)).toBe("a");
  });

  it("never returns another store's names, emails, references or lines", async () => {
    const a = await makeUser("xa");
    const b = await makeUser("xb");
    const mine = await makeStore(a.id, { linked: true });
    const theirs = await makeStore(b.id, { linked: true });
    const tag = `x${SUFFIX}`;
    for (const [store, who] of [[mine, "mine"], [theirs, "theirs"]] as const) {
      await prisma.storeProduct.create({ data: { storeId: store.id, slug: `p-${who}-${tag}`, name: `Shared item ${tag}`, priceCents: 100, stock: 9 } });
      await prisma.storeOrder.create({
        data: {
          reference: `KX-${who}-${tag}`,
          storeId: store.id,
          status: "paid",
          email: `same-${tag}@example.test`,
          name: `Same Person ${tag}`,
          subtotalCents: 100,
          totalCents: 100,
          lines: { create: [{ name: `Shared line ${tag}`, unitCents: 100, qty: 1 }] },
        },
      });
    }
    for (const q of [`Shared item ${tag}`, `Same Person ${tag}`, `same-${tag}@example.test`, `KX-`, `Shared line ${tag}`]) {
      const r = await searchStore(mine, q);
      const all = JSON.stringify(r);
      expect(all, q).not.toContain("theirs");
      expect(all, q).not.toContain(theirs.slug);
    }
    expect((await searchStore(mine, `Shared item ${tag}`)).products).toHaveLength(1);
    expect((await searchStore(mine, `KX-`)).orders.map((o) => o.key)).toEqual([`KX-mine-${tag}`]);
    expect((await searchStore(mine, `Shared line ${tag}`)).orders).toHaveLength(1);
    expect((await searchStore(mine, `Same Person ${tag}`)).customers).toHaveLength(1);
    expect((await searchStore(mine, `same-${tag}@example.test`)).customers).toHaveLength(1);
  });
});

describe("alerts, as the review asked", () => {
  it("keeps last month's paid order out of Earlier this month", async () => {
    const u = await makeUser("month");
    const store = await makeStore(u.id, { linked: true, trialDays: 30 });
    const start = monthStart(new Date());
    await prisma.storeOrder.create({
      data: { reference: `KL-old-${SUFFIX}`, storeId: store.id, status: "paid", email: "o@example.test", name: "Old Order", subtotalCents: 100, totalCents: 100, paidAt: new Date(start.getTime() - DAY), createdAt: new Date(start.getTime() - 2 * DAY) },
    });
    await prisma.storeOrder.create({
      data: { reference: `KL-new-${SUFFIX}`, storeId: store.id, status: "paid", email: "n@example.test", name: "New Order", subtotalCents: 100, totalCents: 100, paidAt: new Date(), createdAt: new Date(start.getTime() - DAY) },
    });
    const keys = (await storeAlerts(store)).map((a) => a.key);
    expect(keys).toContain(`paid:KL-new-${SUFFIX}`);
    expect(keys).not.toContain(`paid:KL-old-${SUFFIX}`);
    signIn(u);
    await markAllReadAction(store.slug).catch(() => undefined);
    const t = text(await html(AlertsPage(args(store.slug))));
    expect(t).not.toContain(`KL-old-${SUFFIX}`);
    expect(t).toContain(`Earlier this month 1 payments KL-new-${SUFFIX} is paid`);
  });

  it("never puts anything from before this month under Earlier this month", () => {
    const now = new Date("2026-12-17T10:00:00Z");
    const old = new Date("2026-11-20T10:00:00Z");
    const seen = new Date("2026-12-16T10:00:00Z");
    const standing = { key: "low", icon: "inventory" as const, title: "t", detail: "d", href: "/", at: old, standing: true };
    const happened = { key: "paid", icon: "payments" as const, title: "t", detail: "d", href: "/", at: old };
    const g = groupAlerts([standing, happened], seen, now);
    expect(g.earlier).toEqual([]);
    expect(g.fresh.map((r) => r.alert.key)).toEqual(["low"]);
    expect(g.unread).toBe(0);
    expect(groupAlerts([standing], null, now).unread).toBe(1);
  });

  it("ignores a cookie time later than a day from now, and one of 16 digits", () => {
    const now = new Date("2026-12-17T10:00:00Z");
    expect(parseSeen(String(now.getTime() + DAY), now)?.getTime()).toBe(now.getTime() + DAY);
    expect(parseSeen(String(now.getTime() + DAY + 1), now)).toBeNull();
    expect(parseSeen("1".repeat(16), now)).toBeNull();
  });

  it("writes the read cookie with its full options, for the owner only", async () => {
    const owner = await makeUser("cookie");
    const staff = await makeUser("cookie-staff");
    const stranger = await makeUser("cookie-x");
    const store = await makeStore(owner.id, { linked: true });
    await prisma.storeMember.create({ data: { storeId: store.id, userId: staff.id, role: "staff" } });
    for (const who of [staff, stranger]) {
      signIn(who);
      expect(await outcome(() => markAllReadAction(store.slug))).toBe("NOT_FOUND");
      expect(jar.size).toBe(0);
    }
    signIn(owner);
    await outcome(() => markAllReadAction(store.slug));
    expect(jar.get(ALERTS_COOKIE)!.opts).toEqual({
      path: `/dashboard/${store.slug}`,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 365 * 86_400,
    });
  });

  it("shows the trial alert only from 3 days out until it ends, with a card and no cover", async () => {
    const u = await makeUser("trial");
    const store = await makeStore(u.id, { linked: true });
    const sub = (await prisma.storeSubscription.findUnique({ where: { storeId: store.id } }))!;
    const now = new Date();
    const at = (ms: number, extra: Partial<typeof sub> = {}) =>
      storeAlerts({ ...store, subscription: { ...sub, trialEndsAt: new Date(now.getTime() + ms), ...extra } }, now).then((list) => list.map((a) => a.key));
    expect(TRIAL_ALERT_DAYS).toBe(3);
    expect(await at(4 * DAY)).toEqual([]);
    expect(await at(TRIAL_ALERT_DAYS * DAY)).toEqual(["trial"]);
    expect(await at(DAY)).toEqual(["trial"]);
    expect(await at(-60_000)).toEqual([]);
    expect(await at(3 * DAY, { complimentary: true })).toEqual([]);
    expect(await at(3 * DAY, { cardAddedAt: null })).toEqual([]);
  });
});
