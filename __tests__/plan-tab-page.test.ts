// Build plan step 2: the owner's Plan tab page against the test database: who
// may open it, which plans it shows, the drawer, the notes after "Email it to
// me", and the payments part (list, free trial, error). Every row made here
// carries a random suffix and is removed in afterAll.
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, set: () => undefined }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn() }),
}));

import { prisma } from "@/lib/db";
import { chargeSucceeded } from "@/lib/billing";
import { resetRateLimits } from "@/lib/rate-limit";
import PlanPage from "@/app/dashboard/[slug]/settings/plan/page";
import { Payments } from "@/app/dashboard/[slug]/settings/plan/payments";
import { emailPlanReceiptAction } from "@/app/dashboard/actions";
import { EMAIL_ME_LIMIT } from "@/lib/plan-documents";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const storeIds: string[] = [];
const userIds: string[] = [];
let pfSeq = Math.floor(Math.random() * 1e9);
const pfId = () => String(6_000_000_000 + ++pfSeq);

async function makeUser(tag: string, name = "Amahle") {
  const id = `pt-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name, role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name, role: "member" };
}

async function makeStore(tag: string, owner: string, sub: Record<string, unknown>, staff?: string) {
  const store = await prisma.store.create({
    data: {
      slug: `pt-${tag}-${SUFFIX}`,
      name: `Pt ${tag}`,
      members: { create: [{ userId: owner, role: "owner" }, ...(staff ? [{ userId: staff, role: "staff" }] : [])] },
      subscription: {
        create: {
          plan: "middle",
          status: "trialing",
          amountCents: 103500,
          trialEndsAt: new Date("2026-11-30T22:00:00Z"),
          cardAddedAt: new Date("2026-11-17T09:00:00Z"),
          ...sub,
        },
      },
    },
  });
  storeIds.push(store.id);
  return store;
}

const page = async (slug: string, search: Record<string, string> = {}) =>
  renderToStaticMarkup((await PlanPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(search) })) as ReactElement);

const outcome = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return "done";
  } catch (e) {
    return (e as Error).message;
  }
};

beforeAll(() => resetRateLimits());

afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.planPayment.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  session.current = null;
  delete process.env.RATE_LIMIT;
  resetRateLimits();
});

describe("who may open the Plan tab", () => {
  it("is the store's owners only; staff and strangers get the same not found, the signed-out are asked to sign in", async () => {
    const owner = await makeUser("pw-owner");
    const staff = await makeUser("w-staff");
    const stranger = await makeUser("w-stranger");
    const s = await makeStore("who", owner.id, {}, staff.id);
    session.current = { user: staff };
    expect(await outcome(() => page(s.slug))).toBe("NOT_FOUND");
    session.current = { user: stranger };
    expect(await outcome(() => page(s.slug))).toBe("NOT_FOUND");
    session.current = null;
    expect(await outcome(() => page(s.slug))).toBe(`REDIRECT /signin?next=${encodeURIComponent(`/dashboard/${s.slug}/settings/plan`)}`);
    session.current = { user: owner };
    expect(await outcome(() => page(s.slug))).toBe("done");
  });
});

describe("the page", () => {
  it("shows a free trial: the frame, the Settings tabs with Plan current, the trial card and the payments loading", async () => {
    // The trial below ends on 30 December 2026, so the page is read on a day
    // inside it; without this the test breaks once that date has passed.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T08:00:00Z") });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const owner = await makeUser("t-owner", "Amahle Dlamini");
    const s = await makeStore("trial", owner.id, { trialEndsAt: new Date("2026-12-30T22:00:00Z") });
    session.current = { user: owner };
    const html = await page(s.slug);
    expect(html).toContain("Your store");
    expect(html).toContain(`>Pt trial<`);
    expect(html).toContain("Store owner · Middle plan");
    expect(html).toContain('aria-label="Settings"');
    expect(html).toMatch(/aria-current="page"[^>]*>Plan</);
    expect(html).toContain(">Free trial<");
    expect(html).toContain("<dt>Trial ends</dt>");
    expect(html).toContain(">30 December<");
    expect(html).toContain(">31 December<");
    expect(html).toContain(`href="/dashboard/${s.slug}/settings/plan/change"`);
    // The payments come in after the page: their loading state shows first.
    expect(html).toContain("Loading your payments…");
    // Customers is built (step 14) and shows in the owner's menu.
    expect(html).toContain("Customers");
    // Share store (OS-share) is built; on a phone, Settings sits under More, as FP-billing-p shows.
    expect(html).toContain(`href="/dashboard/${s.slug}/share"`);
    expect(html).toMatch(new RegExp(`href="/dashboard/${s.slug}/more" class="[^"]*" aria-current="page"`));
  });

  it("sends a plan with no Plan screen yet to today's billing page", async () => {
    const owner = await makeUser("r-owner");
    session.current = { user: owner };
    for (const [tag, sub] of [
      ["pending", { status: "pending_card", cardAddedAt: null }],
      ["cancelled", { status: "cancelled" }],
      ["comp", { status: "active", complimentary: true }],
    ] as const) {
      const s = await makeStore(`r-${tag}`, owner.id, sub);
      expect(await outcome(() => page(s.slug))).toBe(`REDIRECT /dashboard/${s.slug}/billing`);
    }
  });

  it("opens a payment's invoice or receipt in the drawer, and never another store's", async () => {
    // The payment below is for December 2026, so the page is read inside that
    // month; once January came the page showed the month's missed payment.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T08:00:00Z") });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const owner = await makeUser("d-owner");
    const s = await makeStore("drawer", owner.id, {});
    const other = await makeStore("drawer-other", owner.id, {});
    await chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), { pfPaymentId: pfId(), plan: "middle", amountCents: 103500 });
    await chargeSucceeded(other.id, new Date("2026-12-01T04:00:00Z"), { pfPaymentId: pfId(), plan: "middle", amountCents: 103500 });
    // The December charge is a fixed date; keep its paid month running whatever day the suite runs.
    await prisma.storeSubscription.update({ where: { storeId: s.id }, data: { paidUntil: new Date(Date.now() + 20 * 86_400_000) } });
    const mine = (await prisma.planPayment.findFirstOrThrow({ where: { storeId: s.id } })).number;
    const theirs = (await prisma.planPayment.findFirstOrThrow({ where: { storeId: other.id } })).number;
    const n = String(mine).padStart(4, "0");
    session.current = { user: owner };
    const html = await page(s.slug, { doc: `KGB-${n}` });
    expect(html).toContain(">Middle plan<");
    expect(html).toContain("<dt>Next payment</dt>");
    expect(html).toContain(`aria-label="Invoice: KGB-${n} · Middle plan, December"`);
    expect(html).toContain("From Kgosi to Amahle · 01 Dec 2026");
    expect(html).toContain(`aria-label="Invoice KGB-${n}"`);
    expect(html).toContain(`href="/dashboard/${s.slug}/plan/KGB-${n}.pdf"`);
    expect(html).toContain("Email it to me");
    expect(html).toContain("Paid in full on 01 Dec 2026");
    const receipt = await page(s.slug, { doc: `KGR-${n}` });
    expect(receipt).toContain(`aria-label="Receipt: KGR-${n} · Middle plan, December"`);
    expect(receipt).toContain("Payment received");
    const stolen = await page(s.slug, { doc: `KGB-${String(theirs).padStart(4, "0")}` });
    expect(stolen).not.toContain('role="dialog"');
    expect(await page(s.slug, { doc: "nonsense" })).not.toContain('role="dialog"');
  });

  it("shows the note after Email it to me, and the site's words when it's asked too often", async () => {
    const owner = await makeUser("n-owner");
    const s = await makeStore("note", owner.id, {});
    session.current = { user: owner };
    expect(await page(s.slug, { sent: "1" })).toContain("Sent to your email");
    expect(await page(s.slug, { sent: "limit" })).toContain("Too many tries. Wait a minute, then try again.");
    expect(await page(s.slug, { sent: "x" })).not.toContain('role="status" style="position:fixed');
  });
});

describe("the payments part", () => {
  const render = async (el: Promise<ReactElement>) => renderToStaticMarkup(await el);

  it("lists the store's payments newest first", async () => {
    const owner = await makeUser("p-owner");
    const s = await makeStore("pay", owner.id, { status: "active" });
    await chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), { pfPaymentId: pfId(), plan: "middle", amountCents: 103500 });
    await chargeSucceeded(s.id, new Date("2027-01-01T04:00:00Z"), { pfPaymentId: pfId(), plan: "middle", amountCents: 103500 });
    const html = await render(Payments({ storeId: s.id, slug: s.slug, trial: false, firstPayment: "" }) as Promise<ReactElement>);
    expect(html.indexOf("Middle plan, January")).toBeLessThan(html.indexOf("Middle plan, December"));
    expect(html).toContain(`/dashboard/${s.slug}/settings/plan?doc=KGB-`);
  });

  it("says a paying plan's first payment is waiting for PayFast (FP-paying-empty)", async () => {
    const owner = await makeUser("fpw-owner");
    const s = await makeStore("paywait", owner.id, { status: "active" });
    const html = await render(Payments({ storeId: s.id, slug: s.slug, trial: false, firstPayment: "31 December" }) as Promise<ReactElement>);
    expect(html).toContain("No payments yet");
    expect(html).toContain("PayFast hasn’t confirmed your first payment yet.");
  });

  it("says nothing was charged yet in the free trial", async () => {
    const owner = await makeUser("e-owner");
    const s = await makeStore("empty", owner.id, {});
    const html = await render(Payments({ storeId: s.id, slug: s.slug, trial: true, firstPayment: "31 December" }) as Promise<ReactElement>);
    expect(html).toContain("No payments yet");
    expect(html).toContain("After your first payment on 31 December");
  });

  it("shows the error with Try again when the payments can't be read", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const spy = vi.spyOn(prisma.planPayment, "findMany").mockRejectedValueOnce(new Error("db down"));
    try {
      const html = await render(Payments({ storeId: "x", slug: "pt-x", trial: false, firstPayment: "" }) as Promise<ReactElement>);
      expect(html).toContain("Your payments didn&#x27;t load");
      expect(html).toContain('href="/dashboard/pt-x/settings/plan"');
      expect(err).toHaveBeenCalledWith("plan tab: payments didn't load for store x");
    } finally {
      spy.mockRestore();
      err.mockRestore();
    }
  });
});

describe("Email it to me", () => {
  it("queues the receipt to the owner who asked and comes back with the note, or the limit, or nothing for another store's payment", async () => {
    const owner = await makeUser("a-owner");
    const s = await makeStore("act", owner.id, {});
    const other = await makeStore("act-other", owner.id, {});
    await chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), { pfPaymentId: pfId(), plan: "middle", amountCents: 103500 });
    await chargeSucceeded(other.id, new Date("2026-12-01T04:00:00Z"), { pfPaymentId: pfId(), plan: "middle", amountCents: 103500 });
    const n = (await prisma.planPayment.findFirstOrThrow({ where: { storeId: s.id } })).number;
    const theirs = (await prisma.planPayment.findFirstOrThrow({ where: { storeId: other.id } })).number;
    await prisma.emailOutbox.deleteMany({ where: { storeId: { in: [s.id, other.id] } } });
    session.current = { user: owner };
    const tab = `/dashboard/${s.slug}/settings/plan`;
    process.env.RATE_LIMIT = "on";
    resetRateLimits();
    try {
      expect(await outcome(() => emailPlanReceiptAction(s.slug, theirs))).toBe(`REDIRECT ${tab}`);
      expect(await outcome(() => emailPlanReceiptAction(s.slug, -1))).toBe(`REDIRECT ${tab}`);
      for (let i = 0; i < EMAIL_ME_LIMIT.limit - 2; i++) expect(await outcome(() => emailPlanReceiptAction(s.slug, n))).toBe(`REDIRECT ${tab}?sent=1`);
      // Over the limit: back to the tab, drawer closed, so the note can be seen.
      expect(await outcome(() => emailPlanReceiptAction(s.slug, n))).toBe(`REDIRECT ${tab}?sent=limit`);
      const mails = await prisma.emailOutbox.findMany({ where: { storeId: s.id } });
      // The two tries for numbers that aren't this store's counted too.
      expect(mails).toHaveLength(EMAIL_ME_LIMIT.limit - 2);
      expect(new Set(mails.map((m) => m.to))).toEqual(new Set([owner.email]));
      // Staff, and anyone who doesn't own the store, get not found.
      const staffer = await makeUser("a-staff");
      await prisma.storeMember.create({ data: { storeId: s.id, userId: staffer.id, role: "staff" } });
      session.current = { user: staffer };
      expect(await outcome(() => emailPlanReceiptAction(s.slug, n))).toBe("NOT_FOUND");
      const stranger = await makeUser("a-stranger");
      session.current = { user: stranger };
      expect(await outcome(() => emailPlanReceiptAction(s.slug, n))).toBe("NOT_FOUND");
    } finally {
      delete process.env.RATE_LIMIT;
      resetRateLimits();
    }
  });
});
