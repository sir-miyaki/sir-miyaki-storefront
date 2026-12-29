// Build plan step 3: the Overview with figures against the test database
// (TH-overview and its versions): who gets it, real figures from paid orders
// and visits, the range and table links, the fallback note, the rows' links.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", async (orig) => {
  const real = await orig<typeof import("@/lib/kgosi-auth")>();
  return { auth: { ...real.auth, api: { ...real.auth.api, getSession: vi.fn(async () => session.current) } } };
});
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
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
import StoreOverview from "@/app/dashboard/[slug]/page";
import { loadFigures, WAITING_HOURS } from "@/lib/dashboard/figures-data";
import { dayKey, series } from "@/lib/dashboard/figures";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const userIds: string[] = [];
const storeIds: string[] = [];
let orderN = 0;

async function makeUser(tag: string, name = "Amahle Dube") {
  const id = `ovf-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name, role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name, role: "member" };
}
async function makeStore(owner: string, data: Record<string, unknown> = {}, sub: Record<string, unknown> = {}) {
  const slug = `ovf-${SUFFIX}-${storeIds.length}`;
  const store = await prisma.store.create({
    data: {
      slug,
      name: "Kgosi demo: Grocery",
      isDemo: true,
      colorPrimary: "#3E5A1E",
      colorAccent: "#E0892B",
      colorBackground: "#F5F2E8",
      createdAt: new Date(Date.now() - 400 * 86_400_000),
      ...data,
      members: { create: { userId: owner, role: "owner" } },
      subscription: {
        create: { plan: "middle", status: "active", amountCents: 103500, cardAddedAt: new Date(), ...sub },
      },
    },
  });
  storeIds.push(store.id);
  return store;
}
async function order(storeId: string, rand: number, status: string, at: Date, more: Record<string, unknown> = {}) {
  orderN += 1;
  return prisma.storeOrder.create({
    data: { reference: `KF${SUFFIX}${orderN}`.toUpperCase(), storeId, email: "a@example.test", name: "A", subtotalCents: rand * 100, totalCents: rand * 100, status, paidAt: status === "pending_payment" ? null : at, createdAt: at, ...more },
  });
}
const signIn = (u: { id: string; email: string; name: string; role: string } | null) => {
  session.current = u ? { user: u } : null;
};
const page = async (slug: string, search: Record<string, string> = {}) =>
  renderToStaticMarkup((await StoreOverview({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(search) })) as ReactElement);
const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

beforeEach(() => signIn(null));
afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("the Overview with figures (TH-overview)", () => {
  it("shows a store's real figures to its owner, the headline the sum of the chart", async () => {
    const u = await makeUser("figs");
    const store = await makeStore(u.id);
    const now = Date.now();
    await order(store.id, 1240, "paid", new Date(now - 3_600_000));
    await order(store.id, 780, "fulfilled", new Date(now - 86_400_000));
    await order(store.id, 500, "paid", new Date(now - 40 * 86_400_000));
    await order(store.id, 999, "failed", new Date(now - 3_600_000));
    await order(store.id, 300, "pending_payment", new Date(now - 3_600_000));
    await order(store.id, 300, "pending_payment", new Date(now - (WAITING_HOURS + 1) * 3_600_000));
    await prisma.storeProduct.create({ data: { storeId: store.id, slug: "box", name: "Seasonal fruit box", priceCents: 18900, stock: 2 } });
    await prisma.storeProduct.create({ data: { storeId: store.id, slug: "gone", name: "Gone", priceCents: 100, stock: 0 } });
    await prisma.storeVisitDay.create({ data: { storeId: store.id, day: new Date(`${dayKey(new Date())}T00:00:00Z`), count: 7 } });
    signIn(u);
    const markup = await page(store.slug);
    const t = text(markup);
    expect(t).toMatch(/Your store · \w+ \d+ \w+ Overview How Kgosi demo: Grocery is doing, and what needs you today\. add Add product/);
    expect(t).toContain("Sales · last 30 days R2,020 arrow_upward 304% on the 30 days before Paid orders in your store. You keep all of it.");
    expect(t).toContain("Sales · 30 days arrow_upward 304% R2,020");
    expect(t).toContain("visibility 7");
    expect(t).toContain("Needs you today All orders All");
    expect(t).toContain("Seasonal fruit box is running low");
    // Low stock is 3 or fewer left, sold out included (approved 28 Dec).
    expect(t).toContain("Gone is running low");
    expect(t).toContain("0 left. Add more stock");
    expect(t).toContain("is waiting for payment");
    expect(t.match(/is waiting for payment/g)).toHaveLength(2); // computer and phone, the old one left out
    // Links, never scripts: the range, the table, and each row's page.
    expect(markup).toContain(`href="/dashboard/${store.slug}?range=7d"`);
    expect(markup).toContain(`href="/dashboard/${store.slug}?range=12m"`);
    expect(markup).toContain(`href="/dashboard/${store.slug}?view=table" aria-label="Show the figures as a table"`);
    expect(markup).toContain(`href="/dashboard/${store.slug}/products/new"`);
    expect(markup).toMatch(new RegExp(`href="/dashboard/${store.slug}/orders/KF${SUFFIX.toUpperCase()}5"`));
    expect(markup).not.toContain("<script");
    expect(t).not.toContain("SAMPLE DATA");
    expect(t).not.toMatch(/Sample data/i);
    // The top bar's search (TH-overview-search) and the bell's new-alert count.
    expect(markup).toContain('aria-label="Search products, orders and customers"');
    expect(markup).toMatch(/aria-label="Alerts, \d+ new"/);

    const { inputs } = await loadFigures({ ...store, subscription: null });
    const s = series(inputs, "30d");
    expect(s.totalCents).toBe(202_000);
    expect(s.totalCents).toBe(s.points.reduce((a, p) => a + p.cents, 0));
  });

  it("switches the range and shows the table as TH-overview-table", async () => {
    const u = await makeUser("table");
    const store = await makeStore(u.id);
    await order(store.id, 1240, "paid", new Date());
    signIn(u);
    const seven = text(await page(store.slug, { range: "7d" }));
    expect(seven).toContain("Sales · last 7 days R1,240");
    const year = text(await page(store.slug, { range: "12m", view: "table" }));
    expect(year).toContain("Sales · last 12 months R1,240");
    expect(year).toMatch(/show_chart Chart Sales each month for the last 12 months Month Sales Paid orders \w{3} \d{4} R1,240 1/);
    const table = await page(store.slug, { view: "table" });
    expect(table).toContain('aria-label="Show the figures as a chart" aria-current="true"');
    expect(text(table)).toMatch(/Day Sales Paid orders \d+ \w{3} R1,240 1 /);
    // The phone stays 30 days, as a chart.
    expect(text(table)).toContain("Sales · 30 days");
  });

  it("tells an owner whose colour is too light that the dashboard uses a darker shade (TH-overview-fallback)", async () => {
    const u = await makeUser("yellow");
    const store = await makeStore(u.id, { colorPrimary: "#E7B83A", colorAccent: "#E7B83A", colorBackground: "#FFFDF5" });
    await order(store.id, 100, "paid", new Date());
    signIn(u);
    const markup = await page(store.slug);
    expect(text(markup)).toContain(
      "palette Your yellow is too light for text, so your dashboard uses a darker shade of it. Your store keeps your exact yellow. See Look settings",
    );
    expect(markup).toContain(`href="/dashboard/${store.slug}/settings/look"`);
    expect(markup).toContain('role="status"');
  });

  it("shows the note on the first-visit Overview too, above Get your store ready (OO-first-email-confirmed, approved 29 Dec)", async () => {
    const u = await makeUser("confirm-first");
    const store = await makeStore(u.id);
    signIn(u);
    expect(text(await page(store.slug, { email: "confirmed" }))).not.toContain("Your email is confirmed");
    await prisma.user.update({ where: { id: u.id }, data: { emailVerified: true } });
    const t = text(await page(store.slug, { email: "confirmed" }));
    expect(t).toContain(`Take the quick tour check_circle Your email is confirmed Receipts and sign-in links for Kgosi now reach ${u.email}. Get your store ready`);
    expect(text(await page(store.slug))).not.toContain("Your email is confirmed");
  });

  it("shows the email-confirmed note after the confirm link, only once the email really is confirmed (TH-overview-email-confirmed)", async () => {
    const u = await makeUser("confirm");
    const store = await makeStore(u.id);
    await order(store.id, 200, "paid", new Date(Date.now() - 3_600_000));
    signIn(u);
    expect(text(await page(store.slug, { email: "confirmed" }))).not.toContain("Your email is confirmed");
    await prisma.user.update({ where: { id: u.id }, data: { emailVerified: true } });
    const markup = await page(store.slug, { email: "confirmed" });
    expect(markup).toContain('role="status"');
    expect(text(markup)).toContain(`check_circle Your email is confirmed Receipts and sign-in links for Kgosi now reach ${u.email}.`);
    expect(text(markup).indexOf("Your email is confirmed")).toBeLessThan(text(markup).indexOf("Sales · last 30 days"));
    expect(text(await page(store.slug))).not.toContain("Your email is confirmed");
    expect(text(await page(store.slug, { email: "yes" }))).not.toContain("Your email is confirmed");
  });

  it("the confirm link's landing sends the owner to their open store's Overview, else the store list", async () => {
    const { default: EmailConfirmed } = await import("@/app/dashboard/email-confirmed/page");
    const go = async (search: Record<string, string> = {}) => {
      try {
        await EmailConfirmed({ searchParams: Promise.resolve(search) });
        return "none";
      } catch (e) {
        return (e as Error).message;
      }
    };
    signIn(null);
    expect(await go()).toBe(`REDIRECT /signin?next=${encodeURIComponent("/dashboard/email-confirmed")}`);
    const u = await makeUser("landing");
    signIn(u);
    expect(await go()).toBe("REDIRECT /dashboard");
    await makeStore(u.id, { status: "setup" });
    expect(await go()).toBe("REDIRECT /dashboard");
    const open = await makeStore(u.id);
    expect(await go()).toBe(`REDIRECT /dashboard/${open.slug}?email=confirmed`);
    expect(await go({ error: "invalid_token" })).toBe("REDIRECT /dashboard");
  });

  it("is for owners only: staff and a store on hold keep the older page", async () => {
    const owner = await makeUser("own2");
    const staff = await makeUser("staff2");
    const store = await makeStore(owner.id);
    await order(store.id, 100, "paid", new Date());
    await prisma.storeMember.create({ data: { storeId: store.id, userId: staff.id, role: "staff" } });
    signIn(staff);
    expect(text(await page(store.slug))).not.toContain("Needs you today");
    const held = await makeStore(owner.id, { status: "on_hold" });
    await order(held.id, 100, "paid", new Date());
    signIn(owner);
    expect(text(await page(held.slug))).toContain("on hold");
  });

  it("warns of a trial ending within 3 days, with the charge", async () => {
    const u = await makeUser("trial");
    const store = await makeStore(u.id, {}, { status: "trialing", trialEndsAt: new Date(Date.now() + 2 * 86_400_000) });
    await order(store.id, 100, "paid", new Date());
    signIn(u);
    const t = text(await page(store.slug));
    expect(t).toMatch(/Your free trial ends in [23] days Your card is charged R1,035 on \d+ \w+ unless you cancel before then\./);
  });
});
