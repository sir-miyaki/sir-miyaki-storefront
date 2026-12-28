// OS-plan-failed (18 Dec), computer and phone: the owner's Plan tab for a plan
// whose charge failed and isn't paid yet. The words and dates (pure), then the
// page against the test database: who may see it and which plans get it.
import { afterAll, describe, expect, it, vi } from "vitest";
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
import { dayMonth, dayShort, planFailed, payNowHref, type FailedSub } from "@/lib/dashboard/plan-tab";
import PlanPage from "@/app/dashboard/[slug]/settings/plan/page";

const ACTIVE: FailedSub = {
  plan: "middle",
  status: "active",
  amountCents: 103500,
  trialEndsAt: new Date("2026-11-30T22:00:00Z"),
  createdAt: new Date("2026-11-16T09:00:00Z"),
  paidUntil: new Date("2026-12-30T22:00:00Z"),
  cardAddedAt: new Date("2026-11-16T09:00:00Z"),
  complimentary: false,
  chargeFailedAt: new Date("2026-12-31T04:00:00Z"),
};

describe("planFailed: the words and dates", () => {
  it("matches the drawing word for word: tried 31 December, again 3 January, hold on 10 January", () => {
    const f = planFailed(ACTIVE, new Date("2027-01-01T10:00:00Z"));
    expect(f).toEqual({
      title: "Your R1,035 plan payment didn't go through",
      text: "PayFast tried your card on 31 December. It tries again on 3 January. Your store stays open until then.",
      heading: "Middle plan",
      rows: [
        { label: "Amount", value: "R1,035 a month", mono: true },
        { label: "Last try", value: "31 Dec · Didn’t go through" },
        { label: "Next try", value: "3 Jan" },
        { label: "Card", value: "Kept by PayFast" },
      ],
      holdLine: "If the payment still fails on 10 January, your store goes on hold. Nothing is deleted, and it opens again as soon as you pay.",
    });
  });

  it("dates by South African day", () => {
    expect(dayShort(new Date("2026-12-31T22:30:00Z"))).toBe("1 Jan");
    expect(planFailed({ ...ACTIVE, chargeFailedAt: new Date("2026-12-31T22:30:00Z") }, new Date("2027-01-02T00:00:00Z"))?.rows[1].value).toBe("1 Jan · Didn’t go through");
  });

  it("is null for a paid plan, a comped or cancelled one, and once the hold day has come", () => {
    const now = new Date("2027-01-01T10:00:00Z");
    expect(planFailed({ ...ACTIVE, chargeFailedAt: null, paidUntil: new Date("2027-01-30T22:00:00Z") }, now)).toBeNull();
    expect(planFailed({ ...ACTIVE, complimentary: true }, now)).toBeNull();
    expect(planFailed({ ...ACTIVE, status: "cancelled" }, now)).toBeNull();
    expect(planFailed(ACTIVE, new Date("2027-01-10T04:00:00Z"))).toBeNull();
  });

  it("counts a charge that never came in from its due date, as the hold does", () => {
    const f = planFailed({ ...ACTIVE, chargeFailedAt: null }, new Date("2027-01-01T10:00:00Z"));
    expect(f?.text).toBe("PayFast tried your card on 31 December. It tries again on 3 January. Your store stays open until then.");
  });

  it("sends Pay now to the billing page", () => {
    expect(payNowHref("abc")).toBe("/dashboard/abc/billing");
  });
});

const SUFFIX = Math.random().toString(36).slice(2, 8);
const storeIds: string[] = [];
const userIds: string[] = [];

async function makeUser(tag: string) {
  const id = `pf-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name: "Amahle", role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name: "Amahle", role: "member" };
}

async function makeStore(tag: string, owner: string, sub: Record<string, unknown>, staff?: string) {
  const store = await prisma.store.create({
    data: {
      slug: `pf-${tag}-${SUFFIX}`,
      name: `Pf ${tag}`,
      members: { create: [{ userId: owner, role: "owner" }, ...(staff ? [{ userId: staff, role: "staff" }] : [])] },
      subscription: {
        create: {
          plan: "middle",
          status: "active",
          amountCents: 103500,
          trialEndsAt: new Date(Date.now() - 40 * 86_400_000),
          cardAddedAt: new Date(Date.now() - 50 * 86_400_000),
          paidUntil: new Date(Date.now() + 20 * 86_400_000),
          ...sub,
        },
      },
    },
  });
  storeIds.push(store.id);
  return store;
}

const page = async (slug: string) =>
  renderToStaticMarkup((await PlanPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) })) as ReactElement);

const outcome = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return "done";
  } catch (e) {
    return (e as Error).message;
  }
};

afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("the Plan tab with a failed charge", () => {
  it("shows OS-plan-failed to the store's owners only, with real dates and no payments list", async () => {
    const owner = await makeUser("owner");
    const staff = await makeUser("staff");
    const stranger = await makeUser("stranger");
    const first = new Date(Date.now() - 86_400_000);
    const s = await makeStore("failed", owner.id, { chargeFailedAt: first }, staff.id);
    session.current = { user: staff };
    expect(await outcome(() => page(s.slug))).toBe("NOT_FOUND");
    session.current = { user: stranger };
    expect(await outcome(() => page(s.slug))).toBe("NOT_FOUND");
    session.current = { user: owner };
    const html = await page(s.slug);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Your R1,035 plan payment didn&#x27;t go through");
    expect(html).toContain(`PayFast tried your card on ${dayMonth(first)}. It tries again on ${dayMonth(new Date(first.getTime() + 3 * 86_400_000))}.`);
    expect(html).toContain(`>Pay now on PayFast</a>`);
    expect(html).toContain(`href="/dashboard/${s.slug}/billing"`);
    expect(html).toContain("<dt>Last try</dt>");
    expect(html).toContain(`${dayShort(first)} · Didn’t go through`);
    expect(html).toContain("<dt>Next try</dt>");
    expect(html).toContain(`If the payment still fails on ${dayMonth(new Date(first.getTime() + 10 * 86_400_000))}, your store goes on hold.`);
    expect(html).not.toContain("Change plan");
    expect(html).not.toContain("Payments to Kgosi");
  });

  it("keeps the usual Plan card for a paid plan and once the hold day has passed", async () => {
    const owner = await makeUser("owner2");
    const paid = await makeStore("paid", owner.id, {});
    const late = await makeStore("late", owner.id, { chargeFailedAt: new Date(Date.now() - 11 * 86_400_000) });
    session.current = { user: owner };
    for (const s of [paid, late]) {
      const html = await page(s.slug);
      expect(html).not.toContain("Pay now on PayFast");
      expect(html).toContain("Change plan");
    }
  });
});
