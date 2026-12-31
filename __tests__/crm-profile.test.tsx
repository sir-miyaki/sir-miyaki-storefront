/**
 * Kgosi CRM client profile (app/crm/stores/[id]/page.tsx and lib/crm/profile):
 * every health rule and its edges, the billing facts for each plan state, the
 * plan payment history, the merged history's order and cap, who may open the
 * page, and that the existing actions still render. The real lib/platform
 * guards run over a fake Better Auth session. Every row made here carries a
 * random suffix and is removed in afterAll.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { Prisma } from "@prisma/client";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { prisma } from "@/lib/db";
import { formatDate, formatWhen } from "@/lib/crm/ui";
import { CLAIM_PREFIX } from "@/lib/platform";
import {
  CLAIM_LIMIT,
  HISTORY_LIMIT,
  PLAN_PAYMENT_LIMIT,
  SEVERITY,
  amountToCents,
  cancelledByLabel,
  mergeHistory,
  monthlyCents,
  planEvent,
  storeHealth,
  type HealthInput,
  type HealthReason,
} from "@/lib/crm/profile";
import StorePage from "@/app/crm/stores/[id]/manage/page";

const SUF = Math.random().toString(36).slice(2, 8);
const tag = (t: string) => `crmprof-${t}-${SUF}`;
const DAY = 86_400_000;

// ------------------------------------------------------------ health rules --

const NOW = new Date("2026-12-14T10:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
const ahead = (days: number) => new Date(NOW.getTime() + days * DAY);

type Plan = NonNullable<HealthInput["sub"]>;
function plan(over: Partial<Plan> = {}): Plan {
  return {
    status: "active",
    complimentary: false,
    trialEndsAt: ago(20),
    createdAt: ago(40),
    cardAddedAt: ago(34),
    paidUntil: ahead(10),
    cancelledAt: null,
    ...over,
  };
}

function input(over: Partial<HealthInput> = {}): HealthInput {
  return {
    store: { status: "open", createdAt: ago(100) },
    sub: plan(),
    productCount: 5,
    lastOrderAt: ago(2),
    ownerCount: 1,
    ownerLastActiveAt: ago(1),
    planEvents: [{ at: ago(20), kind: "charge" }],
    ...over,
  };
}

function reason(over: Partial<HealthInput>, check: string): HealthReason | undefined {
  return storeHealth(input(over), NOW).reasons.find((r) => r.check === check);
}

describe("storeHealth", () => {
  it("a paying, open store with products, recent orders and an active owner is Healthy", () => {
    const h = storeHealth(input(), NOW);
    expect(h.verdict).toBe("Healthy");
    expect(h.tone).toBe("badgeOk");
    expect(h.reasons.map((r) => r.check)).toEqual(["Store", "Plan", "Charges", "Products", "Orders", "Owner"]);
    expect(h.reasons.every((r) => r.severity === "ok")).toBe(true);
    expect(reason({}, "Plan")?.finding).toBe(`Paying. Paid until ${formatDate(ahead(10))}.`);
    expect(reason({}, "Charges")?.finding).toBe(`The last plan charge came in on ${formatDate(ago(20))}.`);
    expect(reason({}, "Orders")?.finding).toBe(`Last paid order on ${formatDate(ago(2))}.`);
    expect(reason({}, "Owner")?.finding).toBe(`An owner last used Kgosi on ${formatDate(ago(1))}.`);
  });

  it("uses the real clock when no time is given", () => {
    const fresh = new Date();
    const h = storeHealth(input({ sub: plan({ paidUntil: new Date(fresh.getTime() + 10 * DAY) }), lastOrderAt: fresh, ownerLastActiveAt: fresh }));
    expect(h.verdict).toBe("Healthy");
  });

  it("a store still in its owner's sign-up is setting up, not a risk", () => {
    expect(reason({ store: { status: "setup", createdAt: ago(1) } }, "Store")).toEqual({
      check: "Store",
      severity: "ok",
      finding: "Setting up: the owner is still signing up.",
    });
  });

  it("a store on hold is At risk, and At risk reasons are listed first", () => {
    const h = storeHealth(input({ store: { status: "on_hold", createdAt: ago(100) }, productCount: 0 }), NOW);
    expect(h.verdict).toBe("At risk");
    expect(h.tone).toBe("badgeDanger");
    expect(h.reasons[0]).toEqual({ check: "Store", severity: "risk", finding: "On hold. Shoppers can't place orders." });
    expect(h.reasons[1]).toMatchObject({ check: "Products", severity: "attention" });
  });

  it("no plan is At risk and has no charge check", () => {
    const h = storeHealth(input({ sub: null }), NOW);
    expect(h.verdict).toBe("At risk");
    expect(h.reasons.find((r) => r.check === "Plan")?.finding).toBe("This store has no plan, so it can't take orders.");
    expect(h.reasons.find((r) => r.check === "Charges")).toBeUndefined();
  });

  it("a complimentary plan is fine and skips the charge checks, even after a failed charge", () => {
    const over = { sub: plan({ complimentary: true, paidUntil: null, cardAddedAt: null }), planEvents: [{ at: ago(1), kind: "failed" as const }] };
    expect(reason(over, "Plan")).toMatchObject({ severity: "ok", finding: "Complimentary: Kgosi covers the plan and nothing is charged." });
    expect(reason(over, "Charges")).toBeUndefined();
    expect(storeHealth(input(over), NOW).verdict).toBe("Healthy");
  });

  describe("cancelled plans", () => {
    it("still open until the paid month ends: At risk, with the day it goes on hold", () => {
      const over = { sub: plan({ status: "cancelled", cancelledAt: ago(3), paidUntil: ahead(9) }), planEvents: [{ at: ago(1), kind: "failed" as const }] };
      expect(reason(over, "Plan")).toEqual({
        check: "Plan",
        severity: "risk",
        finding: `Cancelled on ${formatDate(ago(3))}. The store stays open until ${formatDate(ahead(9))}, then goes on hold.`,
      });
      // A cancelled plan isn't charged any more, so a failed charge isn't listed.
      expect(reason(over, "Charges")).toBeUndefined();
    });

    it("run out (or never had a card): At risk, says the plan has run out", () => {
      expect(reason({ sub: plan({ status: "cancelled", cancelledAt: ago(40), paidUntil: ago(5) }) }, "Plan")?.finding).toBe(
        `Cancelled on ${formatDate(ago(40))}. The plan has run out, so the store doesn't take orders.`,
      );
      expect(reason({ sub: plan({ status: "cancelled", cardAddedAt: null, paidUntil: null, trialEndsAt: ahead(5) }) }, "Plan")?.finding).toBe(
        "Cancelled. The plan has run out, so the store doesn't take orders.",
      );
    });
  });

  it("waiting for a card Needs attention", () => {
    const over = { sub: plan({ status: "pending_card", cardAddedAt: null, paidUntil: null, trialEndsAt: ahead(14) }), planEvents: [] };
    expect(reason(over, "Plan")).toMatchObject({ severity: "attention", finding: expect.stringContaining("Waiting for the owner's card") });
    expect(storeHealth(input(over), NOW).verdict).toBe("Needs attention");
    expect(storeHealth(input(over), NOW).tone).toBe("badgeWarn");
  });

  describe("a trial with no card on file", () => {
    const trial = (end: Date) => ({ sub: plan({ status: "trialing", cardAddedAt: null, paidUntil: null, trialEndsAt: end }), planEvents: [] });

    it("more than 7 days left is fine", () => {
      expect(reason(trial(new Date(ahead(7).getTime() + 1)), "Plan")).toMatchObject({ severity: "ok", finding: expect.stringMatching(/^On trial until .*\. No card on file yet\.$/) });
    });

    it("7 days or fewer left Needs attention", () => {
      expect(reason(trial(ahead(7)), "Plan")).toEqual({
        check: "Plan",
        severity: "attention",
        finding: `The trial ends on ${formatDate(ahead(7))} and no card is on file yet.`,
      });
      expect(reason(trial(new Date(NOW.getTime() + 60_000)), "Plan")?.severity).toBe("attention");
    });

    it("ended (from the very moment it ends) is At risk", () => {
      expect(reason(trial(NOW), "Plan")).toEqual({
        check: "Plan",
        severity: "risk",
        finding: `The trial ended on ${formatDate(NOW)} and no card is on file.`,
      });
    });

    it("with no trial end stored, counts 14 days from when the plan was made", () => {
      const over = { sub: plan({ status: "trialing", cardAddedAt: null, paidUntil: null, trialEndsAt: null, createdAt: ago(20) }), planEvents: [] };
      expect(reason(over, "Plan")?.severity).toBe("risk");
    });
  });

  describe("a trial with a card on file", () => {
    const trial = (end: Date) => ({ sub: plan({ status: "trialing", paidUntil: null, trialEndsAt: end }), planEvents: [] });

    it("before it ends is fine", () => {
      expect(reason(trial(ahead(2)), "Plan")).toMatchObject({ severity: "ok", finding: `On trial until ${formatDate(ahead(2))}, with a card on file.` });
    });

    it("ended less than 3 days ago with no charge Needs attention", () => {
      expect(reason(trial(NOW), "Plan")).toMatchObject({ severity: "attention", finding: expect.stringContaining("The first charge was due on") });
      expect(reason(trial(new Date(ago(3).getTime() + 1)), "Plan")?.severity).toBe("attention");
    });

    it("ended 3 or more days ago with no charge is At risk, the moment the store stops taking orders", () => {
      expect(reason(trial(ago(3)), "Plan")).toMatchObject({
        severity: "risk",
        finding: expect.stringContaining("the first charge hasn't come in"),
      });
    });
  });

  describe("a paying plan", () => {
    it("with no paid month on record is fine", () => {
      expect(reason({ sub: plan({ paidUntil: null }) }, "Plan")).toMatchObject({ severity: "ok", finding: "Paying. No paid month is on record yet." });
    });

    it("whose paid month ended up to 3 days ago Needs attention", () => {
      expect(reason({ sub: plan({ paidUntil: NOW }) }, "Plan")).toMatchObject({
        severity: "attention",
        finding: `The next charge was due on ${formatDate(NOW)} and hasn't come in yet. PayFast retries for a few days.`,
      });
      expect(reason({ sub: plan({ paidUntil: ago(3) }) }, "Plan")?.severity).toBe("attention");
    });

    it("whose paid month ended more than 3 days ago is At risk", () => {
      expect(reason({ sub: plan({ paidUntil: ago(4) }) }, "Plan")).toMatchObject({
        severity: "risk",
        finding: `The month paid for ended on ${formatDate(ago(4))} and no new charge has come in.`,
      });
    });
  });

  it("an unknown plan status Needs attention", () => {
    expect(reason({ sub: plan({ status: "paused" }) }, "Plan")).toMatchObject({
      severity: "attention",
      finding: "The plan's status (paused) isn't one the CRM knows.",
    });
  });

  describe("charges", () => {
    it("the newest charge failing is At risk, whatever order the notices come in", () => {
      const over = {
        planEvents: [
          { at: ago(30), kind: "charge" as const },
          { at: ago(1), kind: "failed" as const },
          { at: ago(10), kind: "charge" as const },
          { at: ago(0.5), kind: "notice" as const },
        ],
      };
      expect(reason(over, "Charges")).toEqual({ check: "Charges", severity: "risk", finding: `The last plan charge failed, on ${formatDate(ago(1))}.` });
      expect(storeHealth(input(over), NOW).verdict).toBe("At risk");
    });

    it("a charge after a failed one is fine again", () => {
      expect(reason({ planEvents: [{ at: ago(5), kind: "failed" }, { at: ago(2), kind: "charge" }] }, "Charges")?.severity).toBe("ok");
    });

    it("a charge after the plan was cancelled is At risk and asks for a refund", () => {
      const sub = plan({ status: "cancelled", cancelledAt: ago(5) });
      const over = { sub, planEvents: [{ at: ago(30), kind: "charge" as const }, { at: ago(2), kind: "charge" as const }, { at: ago(1), kind: "failed" as const }] };
      expect(reason(over, "Charges")).toEqual({
        check: "Charges",
        severity: "risk",
        finding: `A plan charge came in on ${formatDate(ago(2))}, after the plan was cancelled on ${formatDate(ago(5))}. Refund it.`,
      });
    });

    it("a cancelled plan charged only before its cancel, or with no cancel day, has no charge check", () => {
      const before = [{ at: ago(30), kind: "charge" as const }, { at: ago(5), kind: "charge" as const }, { at: ago(1), kind: "failed" as const }];
      expect(reason({ sub: plan({ status: "cancelled", cancelledAt: ago(5) }), planEvents: before }, "Charges")).toBeUndefined();
      expect(reason({ sub: plan({ status: "cancelled", cancelledAt: null }), planEvents: [{ at: ago(1), kind: "charge" }] }, "Charges")).toBeUndefined();
    });

    it("no charges yet (or only card and other notices) leaves the check out", () => {
      expect(reason({ planEvents: [] }, "Charges")).toBeUndefined();
      expect(reason({ planEvents: [{ at: ago(1), kind: "card" }, { at: ago(1), kind: "rejected" }] }, "Charges")).toBeUndefined();
    });
  });

  it("no products Needs attention; one or more is fine", () => {
    expect(reason({ productCount: 0 }, "Products")).toEqual({ check: "Products", severity: "attention", finding: "No products listed yet." });
    expect(reason({ productCount: 1 }, "Products")?.finding).toBe("1 product listed.");
    expect(reason({ productCount: 12 }, "Products")?.finding).toBe("12 products listed.");
  });

  describe("orders", () => {
    it("an order exactly 30 days ago still counts", () => {
      expect(reason({ lastOrderAt: ago(30) }, "Orders")?.severity).toBe("ok");
    });

    it("none in the last 30 days Needs attention, naming the last one", () => {
      expect(reason({ lastOrderAt: new Date(ago(30).getTime() - 1) }, "Orders")).toMatchObject({
        severity: "attention",
        finding: `No paid orders in the last 30 days. The last one was on ${formatDate(ago(30))}.`,
      });
    });

    it("none ever, in a store at least 30 days old, Needs attention", () => {
      expect(reason({ lastOrderAt: null, store: { status: "open", createdAt: ago(30) } }, "Orders")).toMatchObject({
        severity: "attention",
        finding: "No paid orders in the last 30 days, and none before.",
      });
    });

    it("none yet in a store younger than 30 days isn't counted", () => {
      const over = { lastOrderAt: null, store: { status: "open", createdAt: new Date(ago(30).getTime() + 1) } };
      expect(reason(over, "Orders")).toMatchObject({ severity: "unknown", finding: expect.stringContaining("isn't counted") });
      expect(storeHealth(input(over), NOW).verdict).toBe("Healthy");
      // "Not counted" reasons go last.
      expect(storeHealth(input(over), NOW).reasons.at(-1)?.check).toBe("Orders");
    });
  });

  describe("owner", () => {
    it("no owner yet Needs attention", () => {
      expect(reason({ ownerCount: 0, ownerLastActiveAt: null }, "Owner")).toMatchObject({ severity: "attention", finding: "No owner yet. The claim link hasn't been used." });
    });

    it("no sign-in on record isn't counted", () => {
      expect(reason({ ownerLastActiveAt: null }, "Owner")?.severity).toBe("unknown");
      expect(storeHealth(input({ ownerLastActiveAt: null }), NOW).verdict).toBe("Healthy");
    });

    it("exactly 30 days is fine; longer Needs attention", () => {
      expect(reason({ ownerLastActiveAt: ago(30) }, "Owner")?.severity).toBe("ok");
      expect(reason({ ownerLastActiveAt: new Date(ago(30).getTime() - 1) }, "Owner")).toMatchObject({
        severity: "attention",
        finding: `No owner has used Kgosi since ${formatDate(ago(30))}.`,
      });
    });
  });

  it("each severity has its badge", () => {
    expect(SEVERITY.risk).toEqual({ text: "At risk", tone: "badgeDanger" });
    expect(SEVERITY.attention).toEqual({ text: "Needs attention", tone: "badgeWarn" });
    expect(SEVERITY.ok).toEqual({ text: "Fine", tone: "badgeOk" });
    expect(SEVERITY.unknown).toEqual({ text: "Not counted", tone: "badgeMuted" });
  });
});

// ------------------------------------------------------- billing helpers --

describe("billing helpers", () => {
  it("amountToCents reads plain amounts only", () => {
    expect(amountToCents("575.00")).toBe(57500);
    expect(amountToCents("575")).toBe(57500);
    expect(amountToCents("12.5")).toBe(1250);
    expect(amountToCents("0.00")).toBe(0);
    expect(amountToCents("1.234")).toBeNull();
    expect(amountToCents("-5")).toBeNull();
    expect(amountToCents("abc")).toBeNull();
    expect(amountToCents(null)).toBeNull();
  });

  it("planEvent says what each PayFast notice was, from its status and what it changed", () => {
    const at = ago(1);
    const ev = (valid: boolean, reason: string | null, payload: unknown) => planEvent({ id: "e", valid, reason, payload, createdAt: at });
    expect(ev(false, "bad_signature", { payment_status: "COMPLETE" })).toMatchObject({ kind: "rejected", label: "Notice rejected" });
    expect(ev(true, "ok:card_added", { payment_status: "COMPLETE", amount_gross: "0.00" })).toMatchObject({ kind: "card", label: "Card confirmed by PayFast", amountCents: 0 });
    expect(ev(true, null, { payment_status: "complete", amount_gross: "0.00" }).kind).toBe("card");
    expect(ev(true, "ok:charge_succeeded", { payment_status: "COMPLETE", amount_gross: "575.00" })).toEqual({
      id: "e",
      at,
      kind: "charge",
      label: "Plan charge received",
      paymentStatus: "COMPLETE",
      amountCents: 57500,
    });
    expect(ev(true, null, { payment_status: "COMPLETE", amount_gross: 450 })).toMatchObject({ kind: "charge", amountCents: 45000 });
    expect(ev(true, "ok", { payment_status: "FAILED" })).toMatchObject({ kind: "failed", label: "Plan charge failed", amountCents: null });
    expect(ev(true, "ok:subscription_cancelled", { payment_status: "CANCELLED" }).kind).toBe("cancelled");
    expect(ev(true, "ok", { payment_status: "CANCELLED" })).toMatchObject({ kind: "cancelled", label: "Cancelled in PayFast" });
    expect(ev(true, "ok", { payment_status: "PENDING" })).toMatchObject({ kind: "notice", label: "PayFast notice" });
    expect(ev(true, null, ["x"])).toMatchObject({ kind: "notice", paymentStatus: null, amountCents: null });
  });

  it("cancelledByLabel names who cancelled", () => {
    expect(cancelledByLabel(null)).toBeNull();
    expect(cancelledByLabel(undefined)).toBeNull();
    expect(cancelledByLabel("kgosi:abc")).toBe("the Kgosi team");
    expect(cancelledByLabel("payfast")).toBe("PayFast");
    expect(cancelledByLabel("user123")).toBe("the owner");
  });

  it("monthlyCents is 0 while complimentary", () => {
    expect(monthlyCents({ complimentary: true, amountCents: 57500 })).toBe(0);
    expect(monthlyCents({ complimentary: false, amountCents: 57500 })).toBe(57500);
  });
});

describe("mergeHistory", () => {
  it("puts the newest first, later steps first on a tie, and cuts at the limit", () => {
    const items = [
      { at: ago(5), text: "a", seq: 0 },
      { at: ago(1), text: "b", seq: 1 },
      { at: ago(5), text: "c", seq: 2 },
      { at: ago(3), text: "d", seq: 3 },
    ];
    expect(mergeHistory(items).items.map((i) => i.text)).toEqual(["b", "d", "c", "a"]);
    expect(mergeHistory(items, 2)).toEqual({ items: [items[1], items[3]], total: 4 });
    expect(HISTORY_LIMIT).toBe(50);
  });
});

// --------------------------------------------------------- the page (DB) --

const storeIds: string[] = [];
const userIds: string[] = [];
const paymentIds: string[] = [];

type U = { id: string; email: string; name: string; role: string };
let admin: U;
let owner: U;
let staff: U;

function signIn(u: U | null) {
  session.current = u ? { user: { ...u } } : null;
}

async function makeUser(t: string, role = "member"): Promise<U> {
  const u = { id: tag(t), email: `${tag(t)}@example.test`, name: `Crmprof ${t}`, role };
  await prisma.user.create({ data: u });
  userIds.push(u.id);
  return u;
}

async function makeStore(t: string, data: Record<string, unknown> = {}) {
  const s = await prisma.store.create({ data: { name: `Crmprof ${t}`, slug: tag(t), kind: "Beauty", ...data } });
  storeIds.push(s.id);
  return s;
}

async function makeEvent(refId: string, data: { valid?: boolean; reason?: string | null; payload: Prisma.InputJsonObject; createdAt?: Date }) {
  const e = await prisma.paymentEvent.create({
    data: { kind: "subscription", refId, valid: data.valid ?? true, reason: data.reason ?? null, payload: data.payload, createdAt: data.createdAt },
  });
  paymentIds.push(e.id);
  return e;
}

/** The digest Next puts on notFound()/redirect() errors. */
async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}

const props = (id: string) => ({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) });

function section(name: string): HTMLElement {
  return screen.getByRole("heading", { name }).closest("section") as HTMLElement;
}

/** The value next to a label in the Plan or People card. */
function value(label: string): string | null | undefined {
  return screen.getByText(label, { selector: "dt" }).nextElementSibling?.textContent;
}

function verdict(): string | null | undefined {
  return section("Health").querySelector("h2")?.nextElementSibling?.textContent;
}

function historyTexts(): string[] {
  const rows = within(section("History")).getAllByRole("row").slice(1);
  return rows.map((r) => r.querySelectorAll("td")[1]?.textContent ?? "");
}

const now = Date.now();
const D = (days: number) => new Date(now + days * DAY);

let healthy: { id: string };
let comp: { id: string };
let cancelledPaid: { id: string };
let held: { id: string };
let trial: { id: string };
let pending: { id: string };
let noPlan: { id: string };
let timeline: { id: string };
let busy: { id: string };
let unpaid: { id: string };
let capped: { id: string };
let fiveClaims: { id: string };
// One of each kind of history event for the timeline store, a day apart, so the order is known.
const T = {
  created: D(-12),
  plan: D(-12 + 1 / 86_400),
  owner: D(-11),
  card: D(-10),
  emailQueued: D(-9),
  emailSent: D(-8),
  order: D(-7),
  charge: D(-6),
  failed: D(-5.5),
  cancelled: D(-5),
  claim: D(-4),
  held: D(-3),
};

beforeAll(async () => {
  admin = await makeUser("admin", "kgosi_admin");
  owner = await makeUser("owner");
  staff = await makeUser("staff");

  // Paying, open, with a product, a recent order, an active owner and a charge.
  healthy = await makeStore("healthy", {
    createdAt: D(-60),
    subscription: {
      create: { plan: "starter", status: "active", amountCents: 57500, trialEndsAt: D(-46), cardAddedAt: D(-60), paidUntil: D(14), payfastToken: `tok-${SUF}` },
    },
    members: { create: [{ userId: owner.id, role: "owner" }, { userId: staff.id, role: "staff" }] },
    products: { create: [{ slug: "tee", name: "Tee", priceCents: 30000 }] },
  });
  await prisma.storeOrder.create({
    data: { reference: `KP-H-${SUF.toUpperCase()}`, storeId: healthy.id, status: "paid", email: "s@example.test", name: "Shopper", subtotalCents: 30000, totalCents: 30000, createdAt: D(-2) },
  });
  await prisma.session.create({
    data: { id: tag("sess"), token: `${tag("tok")}-${Math.random()}`, userId: owner.id, expiresAt: D(6), createdAt: D(-3), updatedAt: D(-1) },
  });
  await makeEvent(healthy.id, {
    reason: "ok:charge_succeeded",
    payload: { payment_status: "COMPLETE", amount_gross: "575.00", token: `secret-${SUF}` },
    createdAt: D(-16),
  });

  comp = await makeStore("comp", { subscription: { create: { plan: "middle", status: "active", amountCents: 103500, complimentary: true } } });

  cancelledPaid = await makeStore("cpaid", {
    subscription: {
      create: { plan: "starter", status: "cancelled", amountCents: 57500, trialEndsAt: D(-40), cardAddedAt: D(-54), paidUntil: D(10), cancelledAt: D(-1), cancelledBy: `kgosi:${admin.id}` },
    },
  });

  held = await makeStore("held", {
    status: "on_hold",
    subscription: {
      create: {
        plan: "starter",
        status: "cancelled",
        amountCents: 57500,
        trialEndsAt: D(-70),
        cardAddedAt: D(-84),
        paidUntil: D(-9),
        cancelledAt: D(-20),
        cancelledBy: "payfast",
        planEndHeldAt: D(-8),
      },
    },
  });

  trial = await makeStore("trial", {
    subscription: { create: { plan: "middle", status: "trialing", amountCents: 103500, trialEndsAt: D(3), cardAddedAt: D(-11) } },
  });

  pending = await makeStore("pending", {
    createdAt: D(-2),
    subscription: { create: { plan: "starter", status: "pending_card", amountCents: 57500, trialEndsAt: D(14), createdAt: D(-2) } },
  });
  // A card notice on a plan whose card isn't recorded still shows in the history.
  await makeEvent(pending.id, { reason: "ok:card_added", payload: { payment_status: "COMPLETE", amount_gross: "0.00" }, createdAt: D(-0.5) });

  noPlan = await makeStore("noplan");

  timeline = await makeStore("timeline", {
    createdAt: T.created,
    subscription: {
      create: {
        plan: "starter",
        status: "cancelled",
        amountCents: 57500,
        createdAt: T.plan,
        trialEndsAt: D(-30),
        cardAddedAt: T.card,
        paidUntil: D(-4),
        cancelledAt: T.cancelled,
        cancelledBy: owner.id,
        planEndHeldAt: T.held,
      },
    },
    members: { create: [{ userId: owner.id, role: "owner", createdAt: T.owner }] },
  });
  await prisma.emailOutbox.create({ data: { to: owner.email, subject: `Terms ${SUF}`, body: "b", kind: "trial_terms", storeId: timeline.id, createdAt: T.emailQueued, sentAt: T.emailSent } });
  await prisma.storeOrder.create({
    data: { reference: `KP-T-${SUF.toUpperCase()}`, storeId: timeline.id, status: "pending_payment", email: "s@example.test", name: "Shopper", subtotalCents: 25000, totalCents: 25000, createdAt: T.order },
  });
  await makeEvent(`s_${timeline.id}`, { reason: "ok:card_added", payload: { payment_status: "COMPLETE", amount_gross: "0.00" }, createdAt: T.card });
  await makeEvent(timeline.id, { reason: "ok:charge_succeeded", payload: { payment_status: "COMPLETE", amount_gross: "575.00" }, createdAt: T.charge });
  await makeEvent(timeline.id, { reason: "ok", payload: { payment_status: "FAILED" }, createdAt: T.failed });
  await prisma.verification.create({
    data: { id: tag("claim"), identifier: CLAIM_PREFIX + timeline.id, value: "hash", expiresAt: D(3), createdAt: T.claim, updatedAt: T.claim },
  });

  // Enough rows to fill both lists: 30 sent emails (60 events), 12 orders (the
  // newest events), 25 plan notices.
  busy = await makeStore("busy", {
    createdAt: D(-80),
    subscription: {
      create: { plan: "starter", status: "active", amountCents: 57500, createdAt: D(-80), trialEndsAt: D(-60), cardAddedAt: D(-74), paidUntil: D(5) },
    },
  });
  await prisma.emailOutbox.createMany({
    data: Array.from({ length: 30 }, (_, i) => ({
      to: "o@example.test",
      subject: `Busy mail ${i} ${SUF}`,
      body: "b",
      kind: "trial_reminder",
      storeId: busy.id,
      createdAt: D(-40 + i),
      sentAt: D(-40 + i + 0.1),
    })),
  });
  await prisma.storeOrder.createMany({
    data: Array.from({ length: 12 }, (_, i) => ({
      reference: `KP-B${i}-${SUF.toUpperCase()}`,
      storeId: busy.id,
      status: "paid",
      email: "s@example.test",
      name: "Shopper",
      subtotalCents: 10000,
      totalCents: 10000,
      createdAt: D(-3 + i / 10),
    })),
  });
  const notices = await prisma.paymentEvent.createManyAndReturn({
    data: Array.from({ length: 25 }, (_, i) => ({
      kind: "subscription",
      refId: busy.id,
      valid: true,
      reason: "ok",
      payload: { payment_status: "COMPLETE" },
      createdAt: D(-30 + i),
    })),
  });
  paymentIds.push(...notices.map((n) => n.id));

  // Selling nothing: its only recent orders were never paid for.
  unpaid = await makeStore("unpaid", {
    createdAt: D(-60),
    subscription: { create: { plan: "starter", status: "active", amountCents: 57500, trialEndsAt: D(-46), cardAddedAt: D(-60), paidUntil: D(14) } },
    products: { create: [{ slug: "tee", name: "Tee", priceCents: 30000 }] },
  });
  await prisma.storeOrder.createMany({
    data: (["pending_payment", "failed", "cancelled"] as const).map((status, i) => ({
      reference: `KP-U${i}-${SUF.toUpperCase()}`,
      storeId: unpaid.id,
      status,
      email: "s@example.test",
      name: "Shopper",
      subtotalCents: 10000,
      totalCents: 10000,
      createdAt: D(-1 - i),
    })),
  });

  // 25 plan notices (only the newest 20 are read) and an email older than all
  // of those 20: the history stops at the oldest notice it read, so it never
  // shows the old email with five notices missing in between.
  capped = await makeStore("capped", { createdAt: D(-50) });
  const cappedNotices = await prisma.paymentEvent.createManyAndReturn({
    data: Array.from({ length: 25 }, (_, i) => ({
      kind: "subscription",
      refId: capped.id,
      valid: true,
      reason: "ok",
      payload: { payment_status: "COMPLETE" },
      createdAt: D(-30 + i),
    })),
  });
  paymentIds.push(...cappedNotices.map((n) => n.id));
  await prisma.emailOutbox.create({ data: { to: "o@example.test", subject: `Old ${SUF}`, body: "b", kind: "trial_terms", storeId: capped.id, createdAt: D(-28) } });

  // Exactly as many claim links as the page reads: none was left out, so the
  // history isn't cut and still starts at the store being created.
  fiveClaims = await makeStore("fiveclaims", { createdAt: D(-20) });
  for (let i = 0; i < CLAIM_LIMIT; i++) {
    await prisma.verification.create({
      data: { id: tag(`claim5-${i}`), identifier: CLAIM_PREFIX + fiveClaims.id, value: "hash", expiresAt: D(3), createdAt: D(-10 + i), updatedAt: D(-10 + i) },
    });
  }
});

afterAll(async () => {
  await prisma.paymentEvent.deleteMany({ where: { id: { in: paymentIds } } });
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.verification.deleteMany({ where: { identifier: { in: storeIds.map((id) => CLAIM_PREFIX + id) } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

beforeEach(() => signIn(admin));
afterEach(() => cleanup());

describe("who may open the client profile", () => {
  it("a signed-out visitor is sent to sign in and comes back to the store", async () => {
    signIn(null);
    expect(await nextError(StorePage(props(healthy.id)))).toMatch(new RegExp(`NEXT_REDIRECT;.*/signin\\?next=%2Fcrm%2Fstores%2F${healthy.id};`));
  });

  it("a signed-in member gets a 404, even as the store's owner", async () => {
    signIn(owner);
    expect(await nextError(StorePage(props(healthy.id)))).toMatch(/404/);
    signIn(staff);
    expect(await nextError(StorePage(props(healthy.id)))).toMatch(/404/);
  });

  it("a Kgosi admin sees the profile", async () => {
    render(await StorePage(props(healthy.id)));
    for (const name of ["Health", "Plan", "Plan payments", "History", "Actions"]) {
      expect(screen.getByRole("heading", { name })).toBeInTheDocument();
    }
  });
});

describe("health on the page", () => {
  it("a healthy store says Healthy and lists each check as fine", async () => {
    render(await StorePage(props(healthy.id)));
    expect(verdict()).toBe("Healthy");
    const health = section("Health");
    expect(within(health).getAllByText("Fine")).toHaveLength(6);
    expect(within(health).getByText("1 product listed.")).toBeInTheDocument();
    expect(within(health).getByText(`Last paid order on ${formatDate(D(-2))}.`)).toBeInTheDocument();
    expect(within(health).getByText(`An owner last used Kgosi on ${formatDate(D(-1))}.`)).toBeInTheDocument();
    expect(within(health).getByText(`Paying. Paid until ${formatDate(D(14))}.`)).toBeInTheDocument();
  });

  it("a store on hold with a run-out plan is At risk, worst reasons first", async () => {
    render(await StorePage(props(held.id)));
    expect(verdict()).toBe("At risk");
    const rows = within(section("Health")).getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("Store");
    expect(rows[0]).toHaveTextContent("On hold. Shoppers can't place orders.");
    expect(rows[1]).toHaveTextContent("The plan has run out");
    expect(within(rows[0]).getByText("At risk")).toBeInTheDocument();
  });

  it("a store waiting for its card Needs attention", async () => {
    render(await StorePage(props(pending.id)));
    expect(verdict()).toBe("Needs attention");
    expect(screen.getByText(/Waiting for the owner's card/)).toBeInTheDocument();
    expect(screen.getByText("No owner yet. The claim link hasn't been used.")).toBeInTheDocument();
  });

  it("orders waiting for payment, failed or cancelled don't count as selling", async () => {
    render(await StorePage(props(unpaid.id)));
    expect(verdict()).toBe("Needs attention");
    expect(within(section("Health")).getByText("No paid orders in the last 30 days, and none before.")).toBeInTheDocument();
  });

  it("a store with no plan is At risk", async () => {
    render(await StorePage(props(noPlan.id)));
    expect(verdict()).toBe("At risk");
    expect(screen.getByText("This store has no plan, so it can't take orders.")).toBeInTheDocument();
  });
});

describe("billing on the page", () => {
  it("a paying plan: amount, paid until, when the card was added and its charge, never the token", async () => {
    render(await StorePage(props(healthy.id)));
    expect(value("Plan · amount")).toMatch(/^Starter · R575 a month$/);
    expect(value("Status")).toBe("Paying");
    expect(value("Trial ends")).toBe(formatDate(D(-46)));
    expect(value("Paid until")).toBe(formatDate(D(14)));
    expect(value("Card added")).toBe(formatWhen(D(-60)));
    expect(value("Owner last used Kgosi")).toBe(formatWhen(D(-1)));
    expect(screen.queryByText("Store open until", { selector: "dt" })).not.toBeInTheDocument();
    const payments = section("Plan payments");
    const row = within(payments).getByText("Plan charge received").closest("tr")!;
    expect(row).toHaveTextContent("COMPLETE");
    expect(row).toHaveTextContent("R575");
    expect(within(payments).queryByText(/Showing the newest/)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(`secret-${SUF}`);
    expect(document.body.textContent).not.toContain(`tok-${SUF}`);
  });

  it("a complimentary plan costs R0 a month and needs no card", async () => {
    render(await StorePage(props(comp.id)));
    expect(value("Plan · amount")).toBe("Middle · R0 a month");
    expect(value("Status")).toBe("Complimentary (no card needed)");
    expect(value("Paid until")).toBe("Not charged: complimentary");
    expect(value("Card added")).toBe("—");
    expect(value("Owner last used Kgosi")).toBe("Not on record");
    expect(screen.getByText("No plan payments yet.")).toBeInTheDocument();
  });

  it("a plan cancelled by the Kgosi team that is paid up stays open until its paid month ends", async () => {
    render(await StorePage(props(cancelledPaid.id)));
    expect(value("Status")).toBe("Cancelled");
    expect(value("Paid until")).toBe(formatDate(D(10)));
    expect(value("Cancelled")).toBe(`${formatWhen(D(-1))} by the Kgosi team`);
    expect(value("Store open until")).toBe(formatDate(D(10)));
    expect(screen.queryByText("Put on hold when the plan ran out", { selector: "dt" })).not.toBeInTheDocument();
    expect(screen.getByText(`Cancelled on ${formatDate(D(-1))}. The store stays open until ${formatDate(D(10))}, then goes on hold.`)).toBeInTheDocument();
  });

  it("a plan cancelled in PayFast that ran out shows when its store was put on hold", async () => {
    render(await StorePage(props(held.id)));
    expect(value("Cancelled")).toBe(`${formatWhen(D(-20))} by PayFast`);
    expect(value("Store open until")).toBe("The plan has run out");
    expect(value("Put on hold when the plan ran out")).toBe(formatWhen(D(-8)));
    expect(historyTexts()).toContain("Put on hold: the cancelled plan ran out");
    expect(historyTexts()).toContain("Plan cancelled (PayFast)");
  });

  it("a trial with a card on file has no charge yet", async () => {
    render(await StorePage(props(trial.id)));
    expect(value("Status")).toBe("On trial");
    expect(value("Trial ends")).toBe(formatDate(D(3)));
    expect(value("Paid until")).toBe("No charge yet");
    expect(value("Card added")).toBe(formatWhen(D(-11)));
  });

  it("a plan waiting for its card has none on file", async () => {
    render(await StorePage(props(pending.id)));
    expect(value("Status")).toBe("Waiting for a card");
    expect(value("Card added")).toBe("—");
    expect(value("Paid until")).toBe("No charge yet");
  });

  it("a store with no plan has no billing facts", async () => {
    render(await StorePage(props(noPlan.id)));
    expect(screen.getByText("This store has no plan.")).toBeInTheDocument();
    expect(screen.queryByText("Paid until", { selector: "dt" })).not.toBeInTheDocument();
    expect(screen.getByText("No plan payments yet.")).toBeInTheDocument();
  });

  it("plan payments show the newest 20, and say so", async () => {
    render(await StorePage(props(busy.id)));
    const payments = section("Plan payments");
    expect(within(payments).getAllByRole("row")).toHaveLength(PLAN_PAYMENT_LIMIT + 1);
    expect(within(payments).getByText(`Showing the newest ${PLAN_PAYMENT_LIMIT}.`)).toBeInTheDocument();
    expect(within(payments).getAllByText("—").length).toBeGreaterThan(0);
  });
});

describe("history on the page", () => {
  it("merges every source, newest first, without repeating the card", async () => {
    render(await StorePage(props(timeline.id)));
    expect(historyTexts()).toEqual([
      "Put on hold: the cancelled plan ran out",
      `Claim link made, valid until ${formatDate(D(3))}`,
      "Plan cancelled (owner)",
      "Plan charge failed",
      "Plan charge received: R575",
      `Order KP-T-${SUF.toUpperCase()} placed: R250, now pending payment`,
      `Email sent: Terms ${SUF}`,
      `Email queued: Terms ${SUF}`,
      "Card added",
      "An owner joined the store",
      "Plan set up",
      "Store created",
    ]);
    const firstRow = within(section("History")).getAllByRole("row")[1];
    expect(firstRow).toHaveTextContent(formatWhen(T.held));
    expect(within(section("History")).queryByText(/Showing the newest/)).not.toBeInTheDocument();
    // The owner's email address only shows where the page already showed it.
    expect(within(section("History")).queryByText(new RegExp(owner.email))).not.toBeInTheDocument();
  });

  it("names staff joining and a card notice the plan didn't record", async () => {
    render(await StorePage(props(healthy.id)));
    expect(historyTexts()).toEqual(expect.arrayContaining(["A staff member joined the store", "An owner joined the store", "Plan charge received: R575"]));
    cleanup();
    render(await StorePage(props(pending.id)));
    expect(historyTexts()).toEqual(["Card confirmed by PayFast", "Plan set up", "Store created"]);
  });

  it("is cut at the newest 50, and every order newer than the cut is in it", async () => {
    render(await StorePage(props(busy.id)));
    const texts = historyTexts();
    expect(texts).toHaveLength(HISTORY_LIMIT);
    expect(within(section("History")).getByText(`Showing the newest ${HISTORY_LIMIT}.`)).toBeInTheDocument();
    expect(texts[0]).toBe(`Order KP-B11-${SUF.toUpperCase()} placed: R100, now paid`);
    expect(texts.filter((t) => t.startsWith("Order "))).toHaveLength(12);
    expect(texts.some((t) => t.startsWith(`Order KP-B0-${SUF.toUpperCase()} `))).toBe(true);
    expect(texts).toContain("Plan charge received");
    expect(texts).not.toContain("Store created");
  });

  it("stops at the oldest row of a list that was cut, so nothing is skipped", async () => {
    render(await StorePage(props(capped.id)));
    const texts = historyTexts();
    expect(texts).toHaveLength(PLAN_PAYMENT_LIMIT);
    expect(new Set(texts)).toEqual(new Set(["Plan charge received"]));
    expect(texts).not.toContain(`Email queued: Old ${SUF}`);
    expect(texts).not.toContain("Store created");
    expect(within(section("History")).getByText(`Showing the newest ${PLAN_PAYMENT_LIMIT}.`)).toBeInTheDocument();
  });

  it("isn't cut when a list has exactly as many rows as it reads", async () => {
    render(await StorePage(props(fiveClaims.id)));
    const texts = historyTexts();
    expect(texts.filter((t) => t.startsWith("Claim link made"))).toHaveLength(CLAIM_LIMIT);
    expect(texts).toContain("Store created");
    expect(within(section("History")).queryByText(/Showing the newest/)).not.toBeInTheDocument();
  });

  it("lists an email's queueing and its sending as two items", async () => {
    render(await StorePage(props(timeline.id)));
    expect(historyTexts()).toEqual(expect.arrayContaining([`Email sent: Terms ${SUF}`, `Email queued: Terms ${SUF}`]));
  });
});

describe("existing actions", () => {
  it("every action on a live plan still renders, with its store id", async () => {
    render(await StorePage(props(healthy.id)));
    for (const name of ["Save plan", "Add 7 days", "Make complimentary", "Cancel plan", "Put on hold"]) {
      const button = screen.getByRole("button", { name });
      const form = button.closest("form")!;
      expect(form.querySelector('input[name="storeId"]')).toHaveValue(healthy.id);
    }
    expect(screen.getByRole("link", { name: "Open storefront" })).toHaveAttribute("href", `/${tag("healthy")}`);
    expect(screen.getByText(/A card is on file/)).toBeInTheDocument();
  });

  it("a cancelled plan on hold offers to reopen, and a store with no owner gets the claim link form", async () => {
    render(await StorePage(props(held.id)));
    expect(screen.queryByRole("button", { name: "Cancel plan" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reopen store" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Claim link" })).toBeInTheDocument();
  });
});
