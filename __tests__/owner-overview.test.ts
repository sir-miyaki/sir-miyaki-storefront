// Build plan step 3: the owner's first-visit Overview (designs OO-first,
// OO-first-3, OB-welcome, OB-tour1 to OB-tour3) against the test database:
// who gets it, the to-do list's ticks, the welcome, the tour, word for word.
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
import { currentStep, firstVisitLead, paymentsLinked, todayKick, todoSteps, tourStop, welcomeTitle, TOUR } from "@/lib/dashboard/overview";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const userIds: string[] = [];
const storeIds: string[] = [];

async function makeUser(tag: string, name = "Amahle Dube") {
  const id = `ov-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name, role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name, role: "member" };
}
async function makeStore(owner: string, data: Record<string, unknown> = {}, sub: Record<string, unknown> = {}) {
  const slug = `ov-${SUFFIX}-${storeIds.length}`;
  const store = await prisma.store.create({
    data: {
      slug,
      name: "Amahle Streetwear",
      ...data,
      members: { create: { userId: owner, role: "owner" } },
      subscription: {
        create: { plan: "middle", status: "trialing", amountCents: 103500, trialEndsAt: new Date(Date.now() + 14 * 86_400_000), cardAddedAt: new Date(), ...sub },
      },
    },
  });
  storeIds.push(store.id);
  return store;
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

const savedUrl = process.env.BETTER_AUTH_URL;
beforeEach(() => {
  process.env.BETTER_AUTH_URL = "https://kgosi.shop";
  signIn(null);
});
afterAll(async () => {
  if (savedUrl === undefined) delete process.env.BETTER_AUTH_URL;
  else process.env.BETTER_AUTH_URL = savedUrl;
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("the to-do list's steps", () => {
  const plain = {
    slug: "s",
    payfastMerchantId: null,
    payfastMerchantKey: null,
    paystackSecretKey: null,
    paystackLinkedAt: null,
    logoUrl: null,
    sharedAt: null,
    colorPrimary: "#1F4D3A",
    colorAccent: "#B8954F",
    colorBackground: "#F3EEE4",
  };
  it("ticks each step from the store itself, and opens the page it needs", () => {
    const steps = todoSteps(plain, 0);
    expect(steps.map((s) => [s.label, s.done, s.href])).toEqual([
      ["Make your store", true, null],
      ["Add your first product", false, "/dashboard/s/products/new"],
      ["Link PayFast so shoppers can pay you", false, "/dashboard/s/settings/payments"],
      ["Choose your colours and logo", false, "/dashboard/s/settings/look"],
      ["Share your store", false, "/dashboard/s/share"],
    ]);
    expect(currentStep(steps)).toBe(1);
    const more = todoSteps({ ...plain, payfastMerchantId: "10000100", payfastMerchantKey: "k", logoUrl: "https://x/l.png", sharedAt: new Date() }, 2);
    expect(more.every((s) => s.done)).toBe(true);
    expect(currentStep(more)).toBe(-1);
    // Paystack counts as linked too; a merchant id alone doesn't.
    expect(paymentsLinked({ ...plain, paystackSecretKey: "enc", paystackLinkedAt: new Date() })).toBe(true);
    expect(paymentsLinked({ ...plain, payfastMerchantId: "10000100" })).toBe(false);
    // The store's own colours tick the look, without a logo.
    expect(todoSteps({ ...plain, colorPrimary: "#3E5A1E" }, 0)[3].done).toBe(true);
  });

  it("heads the page in South Africa's time and greets the owner by first name", () => {
    expect(todayKick(new Date("2026-12-17T21:30:00Z"))).toBe("Your store · Thursday 17 December");
    expect(todayKick(new Date("2026-12-17T22:30:00Z"))).toBe("Your store · Friday 18 December");
    expect(welcomeTitle("  Amahle   Dube ")).toBe("Welcome, Amahle");
    expect(tourStop("2")).toBe(2);
    expect(tourStop(["3", "1"])).toBe(3);
    for (const bad of ["0", "4", "1x", "", undefined]) expect(tourStop(bad)).toBeNull();
    expect(firstVisitLead(todoSteps({ slug: "s", payfastMerchantId: null, payfastMerchantKey: null, paystackSecretKey: null, paystackLinkedAt: null, logoUrl: null, sharedAt: null, colorPrimary: null, colorAccent: null, colorBackground: null, colorPrimaryHover: null }, 0))).toBe(
      "Your store is made. A few steps and shoppers can buy from you.",
    );
    expect(TOUR.map((t) => t.title)).toEqual(["Your to-do list", "Your store so far", "Where everything lives"]);
  });
});

describe("the first-visit Overview (OO-first)", () => {
  it("shows the to-do list and the store so far, word for word", async () => {
    const u = await makeUser("first");
    const store = await makeStore(u.id);
    signIn(u);
    const markup = await page(store.slug);
    const t = text(markup);
    expect(t).toMatch(/Your store · \w+ \d+ \w+ Welcome, Amahle Your store is made\. A few steps and shoppers can buy from you\. tour Take the quick tour/);
    expect(t).toContain(
      "Get your store ready 1 of 5 done check_circle Make your store radio_button_checked Add your first product Start radio_button_unchecked Link PayFast so shoppers can pay you Open radio_button_unchecked Choose your colours and logo Open radio_button_unchecked Share your store Open",
    );
    expect(t).toContain(
      "Your store so far Sales, orders and visits show here after your first order. receipt_long Orders None yet chevron_right group Customers None yet chevron_right visibility Store visits None yet chevron_right",
    );
    expect(markup).toContain('role="progressbar" aria-valuenow="1" aria-valuemin="0" aria-valuemax="5" aria-label="1 of 5 steps done"');
    expect(markup).toContain('style="width:20%"');
    expect(markup).toContain(`href="/dashboard/${store.slug}?tour=1#tour"`);
    expect(markup).toContain(`href="/dashboard/${store.slug}/products/new">Start</a>`);
    expect(markup).toContain(`href="/dashboard/${store.slug}/orders" aria-label="Open Orders"`);
    expect(markup).not.toContain('role="dialog"');
    expect(markup).not.toContain("Your store is ready.");
    // The frame: Overview current, Share store and More there.
    expect(markup).toMatch(new RegExp(`href="/dashboard/${store.slug}" aria-current="page"`));
  });

  it("follows the store's own colours, and Kgosi's on a new store (TH-overview, OO-first)", async () => {
    const u = await makeUser("colours");
    const kgosi = await makeStore(u.id);
    const grocery = await makeStore(u.id, { colorPrimary: "#3E5A1E", colorAccent: "#E0892B", colorBackground: "#F5F2E8" });
    signIn(u);
    expect(await page(kgosi.slug)).toContain("--frame-primary:#1F4D3A;--frame-hover:#2A6249;--frame-text:#F3EEE4;--frame-accent:#D4B97A;--frame-metal:#B8954F");
    const g = await page(grocery.slug);
    expect(g).toContain("--frame-primary:#3E5A1E");
    expect(g).toContain("--frame-text:#F5F2E8");
    expect(g).toContain("--frame-metal:#E0892B");
    // A store in its own colours has its look chosen already.
    expect(text(g)).toContain("check_circle Choose your colours and logo");
  });

  it("ticks three steps as OO-first-3 shows", async () => {
    const u = await makeUser("three");
    const store = await makeStore(u.id, { payfastMerchantId: "10000100", payfastMerchantKey: "abc" });
    await prisma.storeProduct.create({ data: { storeId: store.id, slug: "tee", name: "Tee", priceCents: 10000 } });
    signIn(u);
    const markup = await page(store.slug);
    expect(text(markup)).toContain(
      "Get your store ready 3 of 5 done check_circle Make your store check_circle Add your first product check_circle Link PayFast so shoppers can pay you radio_button_checked Choose your colours and logo Start radio_button_unchecked Share your store Open",
    );
    expect(markup).toContain('style="width:60%"');
  });

  it("shows all five steps done before the first order (OO-first-done, OO-first-done-p)", async () => {
    const u = await makeUser("done");
    const store = await makeStore(u.id, { payfastMerchantId: "10000100", payfastMerchantKey: "abc", logoUrl: "https://example.test/logo.png", sharedAt: new Date() });
    await prisma.storeProduct.create({ data: { storeId: store.id, slug: "tee", name: "Tee", priceCents: 10000 } });
    signIn(u);
    const markup = await page(store.slug);
    const t = text(markup);
    expect(t).toMatch(/Welcome, Amahle Your store is made\. Your store is ready for shoppers\. Your first order shows here\. tour Take the quick tour/);
    expect(t).toContain(
      "Get your store ready 5 of 5 done check_circle Make your store check_circle Add your first product check_circle Link PayFast so shoppers can pay you check_circle Choose your colours and logo check_circle Share your store Your store so far",
    );
    expect(markup).toContain('aria-valuenow="5" aria-valuemin="0" aria-valuemax="5" aria-label="5 of 5 steps done"');
    expect(markup).toContain('style="width:100%"');
    expect(t).not.toMatch(/\b(Start|Open)\b(?! Orders)/);
    expect(t).not.toContain("A few steps");
  });

  it("ticks Paystack, a logo and a first share on the page itself", async () => {
    const u = await makeUser("ticks");
    const store = await makeStore(u.id, { paystackSecretKey: "enc", paystackLinkedAt: new Date(), logoUrl: "https://images.unsplash.com/l", sharedAt: new Date() });
    signIn(u);
    expect(text(await page(store.slug))).toContain(
      "4 of 5 done check_circle Make your store radio_button_checked Add your first product Start check_circle Link PayFast so shoppers can pay you check_circle Choose your colours and logo check_circle Share your store",
    );
  });

  it("ignores a tour stop or a welcome it doesn't know", async () => {
    const u = await makeUser("odd");
    const store = await makeStore(u.id);
    signIn(u);
    const odd: Record<string, string>[] = [{ tour: "9" }, { tour: "0" }, { welcome: "0" }, { welcome: "yes" }];
    for (const search of odd) {
      const markup = await page(store.slug, search);
      expect(markup).not.toContain('role="dialog"');
      expect(markup).not.toContain("Your store is ready.");
      expect(text(markup)).toContain("Take the quick tour");
    }
  });

  it("welcomes the owner after sign-up (OB-welcome), with no tour button", async () => {
    const u = await makeUser("welcome");
    const store = await makeStore(u.id);
    signIn(u);
    const markup = await page(store.slug, { welcome: "1" });
    const t = text(markup);
    expect(t).toContain(`Your store is ready. Shoppers can see it at kgosi.shop/${store.slug} . Show me around Not now`);
    expect(markup).toContain('aria-label="Your store is ready"');
    expect(markup).toContain(`href="/dashboard/${store.slug}?tour=1#tour">Show me around</a>`);
    expect(markup).toContain(`href="/dashboard/${store.slug}">Not now</a>`);
    expect(t).not.toContain("Take the quick tour");
    // The note comes before the page's title.
    expect(t.indexOf("Your store is ready.")).toBeLessThan(t.indexOf("Welcome, Amahle"));
  });

  it("takes the owner round the quick tour, ringing each part (OB-tour1 to 3)", async () => {
    const u = await makeUser("tour");
    const store = await makeStore(u.id);
    signIn(u);
    const base = `/dashboard/${store.slug}`;

    const one = await page(store.slug, { tour: "1", welcome: "1" });
    expect(text(one)).toContain(
      "Quick tour · 1 of 3 Skip tour Your to-do list Work down this list and your store is ready to sell. Each step opens the page you need. radio_button_checked Your to-do list radio_button_unchecked Your store so far radio_button_unchecked Where everything lives Next",
    );
    expect(one).toContain('role="dialog" aria-label="Quick tour, stop 1 of 3"');
    expect(one).toContain(`href="${base}?tour=2#tour">Next</a>`);
    expect(one).toContain('id="tour" tabindex="-1" role="dialog"');
    expect(one).not.toContain(">Back<");
    expect(one).not.toContain("Your store is ready.");
    expect(one).toMatch(/<section class="[^"]*_ring_[^"]*" aria-labelledby="todo-h"/);
    expect(one).not.toMatch(/<section class="[^"]*_ring_[^"]*" aria-labelledby="sofar-h"/);

    const two = await page(store.slug, { tour: "2" });
    expect(text(two)).toContain(
      "Quick tour · 2 of 3 Skip tour Your store so far Orders, customers and visits show here. Tap a row to see the list. check_circle Your to-do list radio_button_checked Your store so far radio_button_unchecked Where everything lives Back Next",
    );
    expect(two).toContain(`href="${base}?tour=1#tour">Back</a>`);
    expect(two).toMatch(/<section class="[^"]*_ring_[^"]*" aria-labelledby="sofar-h"/);

    const three = await page(store.slug, { tour: "3" });
    expect(text(three)).toContain(
      "Quick tour · 3 of 3 Skip tour Where everything lives Products, Orders and Settings are in the menu. More has delivery, staff and security. You can take this tour again from Overview. check_circle Your to-do list check_circle Your store so far radio_button_checked Where everything lives Back Done",
    );
    expect(three).toContain(`href="${base}">Done</a>`);
    expect(three).toContain(`href="${base}">Skip tour</a>`);
    // The menu is ringed: the side menu and the phone's tabs.
    expect(three.match(/<nav aria-label="Store" class="[^"]*_ring_/g)).toHaveLength(2);
    expect(three).not.toMatch(/<section class="[^"]*_ring_/);
  });

  it("is only for the owner of an open store whose plan runs and has no paid order yet", async () => {
    const owner = await makeUser("older");
    const staff = await makeUser("staffer");
    const paid = await makeStore(owner.id);
    await prisma.storeOrder.create({
      data: { reference: `OV${SUFFIX}1`, storeId: paid.id, email: "a@example.test", name: "A", address: "1 Road", subtotalCents: 100, deliveryCents: 0, totalCents: 100, status: "paid" },
    });
    signIn(owner);
    expect(text(await page(paid.slug))).not.toContain("Get your store ready");

    const shared = await makeStore(owner.id);
    await prisma.storeMember.create({ data: { storeId: shared.id, userId: staff.id, role: "staff" } });
    signIn(staff);
    expect(text(await page(shared.slug))).not.toContain("Get your store ready");

    // A plan covered by Kgosi with paid orders gets the Overview with figures too (TH-overview).
    const coveredPaid = await makeStore(owner.id, {}, { status: "active", complimentary: true });
    await prisma.storeOrder.create({
      data: { reference: `OV${SUFFIX}2`, storeId: coveredPaid.id, email: "a@example.test", name: "A", address: "1 Road", subtotalCents: 100, deliveryCents: 0, totalCents: 100, status: "fulfilled" },
    });
    signIn(owner);
    expect(text(await page(coveredPaid.slug))).toContain("Needs you today");

    const cancelled = await makeStore(owner.id, {}, { status: "cancelled" });
    const cancelledCovered = await makeStore(owner.id, {}, { status: "cancelled", complimentary: true });
    const lapsed = await makeStore(owner.id, {}, { trialEndsAt: new Date(Date.now() - 30 * 86_400_000) });
    for (const s of [cancelled, cancelledCovered, lapsed]) expect(text(await page(s.slug))).not.toContain("Get your store ready");

    const waiting = await makeStore(owner.id, {}, { status: "pending_card", cardAddedAt: null });
    const held = await makeStore(owner.id, { status: "on_hold" });
    const covered = await makeStore(owner.id, {}, { status: "active", complimentary: true });
    signIn(owner);
    expect(text(await page(waiting.slug))).toContain("Add your card");
    expect(text(await page(held.slug))).toContain("on hold");
    expect(text(await page(covered.slug))).toContain("Get your store ready");
  });
});
