// The owner's plan change against the test database: who may open each
// screen (FG-plan, FG-pick, FG-confirm, FG-done), the words they show, the
// change itself (PayFast first, the plan only from the next payment), the
// email after FG-confirm, the rate limit, that nothing is called paid until
// PayFast's verified notice, and that the product limit follows the new plan.
// Every row made here carries a random suffix and is removed in afterAll.
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createHash } from "node:crypto";
import { fakeKey } from "./support/fake-keys";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
// fetched: the press came from scripts, so Next set its next-action header.
const call = { fetched: false };
vi.mock("next/headers", () => ({ headers: async () => new Headers(call.fetched ? { "next-action": "7f00" } : {}), cookies: async () => ({ get: () => undefined, set: () => undefined }) }));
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

// PayFast's API: every call is recorded; `payfastOk` decides the answer.
const payfast = { ok: true, calls: [] as Array<{ url: string; body: string }> };
const realFetch = globalThis.fetch;

import { prisma } from "@/lib/db";
import { resetRateLimits, LIMITS } from "@/lib/rate-limit";
import { ownerChangePlan, ownerKeepPlan } from "@/lib/plan-change";
import { planInForce } from "@/lib/plan-change-words";
import { cancelPlan } from "@/lib/billing";
import { handleItn } from "@/lib/shop/itn";
import { paramString, pfEncode, type Fetcher } from "@/lib/payfast";
import { activeProduct, activeProducts, shownProductIds } from "@/lib/shop/store";
import { createProduct } from "@/lib/dashboard/products";
import { changeOwnerPlanAction, keepOwnerPlanAction } from "@/app/dashboard/actions";
import ChangePlanPage from "@/app/dashboard/[slug]/settings/plan/change/page";
import PickPlanPage from "@/app/dashboard/[slug]/settings/plan/change/pick/page";
import ConfirmPlanPage from "@/app/dashboard/[slug]/settings/plan/change/confirm/page";
import PlanChangedPage from "@/app/dashboard/[slug]/settings/plan/change/done/page";
import PlanPage from "@/app/dashboard/[slug]/settings/plan/page";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const storeIds: string[] = [];
const userIds: string[] = [];
const ENV_KEYS = ["PAYFAST_MODE", "PAYFAST_MERCHANT_ID", "PAYFAST_MERCHANT_KEY", "PAYFAST_PASSPHRASE", "RATE_LIMIT"] as const;
const savedEnv: Record<string, string | undefined> = {};
const PLATFORM = { id: "10000100", key: fakeKey("sk", "test", "pfplatform"), pass: fakeKey("sk", "test", "pfpassphrase") };
const DAY = 86_400_000;
let tokenSeq = 0;

async function makeUser(tag: string) {
  const id = `pc-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name: "Amahle", role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name: "Amahle", role: "member" };
}

async function makeStore(tag: string, owner: string, sub: Record<string, unknown> = {}, staff?: string) {
  const token = `test-token-0000-0000-${String(++tokenSeq).padStart(12, "0")}`;
  const store = await prisma.store.create({
    data: {
      slug: `pc-${tag}-${SUFFIX}`,
      name: `Pc ${tag}`,
      status: "open",
      members: { create: [{ userId: owner, role: "owner" }, ...(staff ? [{ userId: staff, role: "staff" }] : [])] },
      subscription: {
        create: {
          plan: "middle",
          status: "trialing",
          amountCents: 103500,
          trialEndsAt: new Date("2026-12-30T22:00:00Z"),
          cardAddedAt: new Date("2026-12-16T09:00:00Z"),
          payfastToken: token,
          ...sub,
        },
      },
    },
  });
  storeIds.push(store.id);
  return store;
}

const as = (u: { id: string; email: string; name: string; role: string } | null) => {
  session.current = u ? { user: u } : null;
};
const html = async (el: Promise<unknown>) => renderToStaticMarkup((await el) as ReactElement);
const outcome = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return "done";
  } catch (e) {
    return (e as Error).message;
  }
};
const p = (slug: string) => ({ params: Promise.resolve({ slug }) });
const sub = (storeId: string) => prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } });

beforeAll(() => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  process.env.PAYFAST_MODE = "sandbox";
  process.env.PAYFAST_MERCHANT_ID = PLATFORM.id;
  process.env.PAYFAST_MERCHANT_KEY = PLATFORM.key;
  process.env.PAYFAST_PASSPHRASE = PLATFORM.pass;
  globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    payfast.calls.push({ url: String(url), body: String(init?.body ?? "") });
    return new Response("{}", { status: payfast.ok ? 200 : 400 });
  }) as typeof fetch;
});

beforeEach(() => {
  payfast.ok = true;
  payfast.calls = [];
  resetRateLimits();
});

afterAll(async () => {
  globalThis.fetch = realFetch;
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.paymentEvent.deleteMany({ where: { refId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("who may open the screens", () => {
  it("only the store's owner; others are sent away", async () => {
    const owner = await makeUser("acc-o");
    const staff = await makeUser("acc-s");
    const other = await makeUser("acc-x");
    const s = await makeStore("acc", owner.id, {}, staff.id);
    for (const u of [null, staff, other]) {
      as(u);
      for (const run of [
        () => ChangePlanPage({ ...p(s.slug), searchParams: Promise.resolve({}) }),
        () => PickPlanPage(p(s.slug)),
        () => ConfirmPlanPage({ ...p(s.slug), searchParams: Promise.resolve({ plan: "starter" }) }),
        () => PlanChangedPage(p(s.slug)),
      ]) {
        expect(await outcome(run)).not.toBe("done");
      }
      const f = new FormData();
      f.set("plan", "starter");
      expect(await outcome(() => changeOwnerPlanAction(s.slug, f))).not.toMatch(/change\/done/);
    }
    expect((await sub(s.id)).nextPlan).toBeNull();
    expect(payfast.calls).toHaveLength(0);
  });

  it("plans the flow can't change go to today's billing page", async () => {
    const owner = await makeUser("bill");
    as(owner);
    for (const [tag, data] of [
      ["wait", { status: "pending_card", cardAddedAt: null, payfastToken: null }],
      ["comp", { complimentary: true }],
      ["cxl", { status: "cancelled" }],
      ["notoken", { payfastToken: null }],
    ] as const) {
      const s = await makeStore(`bill-${tag}`, owner.id, data);
      expect(await outcome(() => PickPlanPage(p(s.slug)))).toBe(`REDIRECT /dashboard/${s.slug}/billing`);
    }
  });
});

describe("the screens", () => {
  it("the Plan tab's Change plan goes to FG-plan", async () => {
    // The trial made by makeStore ends on 30 December 2026, so the tab is read
    // on a day inside it; without this the test breaks once that date passes.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T08:00:00Z") });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const owner = await makeUser("tab");
    const s = await makeStore("tab", owner.id);
    as(owner);
    const out = await html(PlanPage({ ...p(s.slug), searchParams: Promise.resolve({}) }));
    expect(out).toContain(`href="/dashboard/${s.slug}/settings/plan/change"`);
    expect(out).not.toContain(`href="/dashboard/${s.slug}/billing"`);
  });

  it("FG-plan, FG-pick and FG-confirm read as drawn", async () => {
    const owner = await makeUser("words");
    const s = await makeStore("words", owner.id);
    as(owner);
    const plan = await html(ChangePlanPage({ ...p(s.slug), searchParams: Promise.resolve({}) }));
    for (const w of [
      "Middle plan",
      "Free trial until 30 December. Then R1,035 a month, charged on PayFast.",
      "Next charge",
      "R1,035 on 31 December",
      "Kept by PayFast",
      "None · R69 a month each",
      "Receipts",
      "No charges yet. Your first receipt arrives by email on 31 December.",
      `href="/dashboard/${s.slug}/settings/plan/change/pick"`,
      `href="/dashboard/${s.slug}/billing?step=start"`,
    ]) {
      expect(plan).toContain(w);
    }
    expect(plan).not.toContain("Too many tries");
    expect(await html(ChangePlanPage({ ...p(s.slug), searchParams: Promise.resolve({ limit: "1" }) }))).toContain("Too many tries. Wait a minute, then try again.");

    const pick = await html(PickPlanPage(p(s.slug)));
    for (const w of [
      "Pick a plan",
      "You can change again at any time.",
      "R575 a month",
      "Fewer products and no extra staff.",
      "Your plan now.",
      "Coming soon.",
      "Continue",
      "Cancel",
      `action="/dashboard/${s.slug}/settings/plan/change/confirm"`,
    ]) {
      expect(pick).toContain(w);
    }
    // Pay yearly comes off until yearly billing exists (29 Dec).
    expect(pick).not.toContain("Pay yearly");
    expect(pick).not.toContain("value=\"yearly\"");
    expect(pick).toMatch(/checked="" value="starter"/);
    expect(pick).toMatch(/disabled="" name="plan" value="pro"/);

    const confirm = await html(ConfirmPlanPage({ ...p(s.slug), searchParams: Promise.resolve({ plan: "starter" }) }));
    for (const w of [
      'aria-label="Move to Starter?"',
      "Starter is R575 a month, from 31 December when your trial ends. Your store, products and orders stay as they are.",
      "You&#x27;ll lose 1 thing",
      "Starter has a smaller product limit than Middle. Products over the limit are hidden, not deleted.",
      "Move to Starter",
      "Keep Middle",
      'name="plan" value="starter"',
    ]) {
      expect(confirm).toContain(w);
    }
    expect(confirm).not.toContain('role="alert"');
    expect(confirm).not.toContain("PayFast didn’t accept the change");
    for (const bad of ["middle", "pro", "yearly", ""]) {
      expect(await outcome(() => ConfirmPlanPage({ ...p(s.slug), searchParams: Promise.resolve({ plan: bad }) }))).toBe(
        `REDIRECT /dashboard/${s.slug}/settings/plan/change/pick`,
      );
    }
    expect(await outcome(() => PlanChangedPage(p(s.slug)))).toBe(`REDIRECT /dashboard/${s.slug}/settings/plan/change`);
  });
});

describe("the change", () => {
  it("a fetched Move press answers with FG-done's address, so a remounted form still lands there", async () => {
    const owner = await makeUser("fetched");
    const s = await makeStore("fetched", owner.id);
    as(owner);
    const f = new FormData();
    f.set("plan", "starter");
    call.fetched = true;
    try {
      expect(await changeOwnerPlanAction(s.slug, f)).toEqual({ target: `/dashboard/${s.slug}/settings/plan/change/done` });
    } finally {
      call.fetched = false;
    }
  });

  it("Move to Starter: PayFast first, then the change from the next payment, then FG-done and the email", async () => {
    const owner = await makeUser("move");
    const s = await makeStore("move", owner.id);
    as(owner);
    const f = new FormData();
    f.set("plan", "starter");
    expect(await outcome(() => changeOwnerPlanAction(s.slug, f))).toBe(`REDIRECT /dashboard/${s.slug}/settings/plan/change/done`);

    expect(payfast.calls).toHaveLength(1);
    expect(payfast.calls[0].url).toMatch(/^https:\/\/api\.payfast\.co\.za\/subscriptions\/test-token-[0-9-]+\/update\?testing=true$/);
    expect(payfast.calls[0].body).toBe("amount=57500");

    const row = await sub(s.id);
    // Nothing is paid or switched yet: the store keeps Middle until the next payment.
    expect(row).toMatchObject({ plan: "middle", amountCents: 103500, status: "trialing", nextPlan: "starter" });
    expect(row.nextPlanFrom).toEqual(new Date("2026-12-30T22:00:00Z"));
    expect(row.planChangedAt).toBeInstanceOf(Date);
    expect(await prisma.planPayment.count({ where: { storeId: s.id } })).toBe(0);

    const done = await html(PlanChangedPage(p(s.slug)));
    for (const w of [
      "You&#x27;re on Starter from 31 December",
      "We emailed you a note of the change.",
      "Starter plan",
      "Free trial until 30 December. Then R575 a month, charged on PayFast.",
      "Change plan",
      "Cancel plan",
    ]) {
      expect(done).toContain(w);
    }
    // FG-done's toast, as drawn: check_circle and "Plan changed".
    expect(done).toMatch(/role="status"[^>]*position:fixed[^]*check_circle[^]*Plan changed/);

    const mails = await prisma.emailOutbox.findMany({ where: { storeId: s.id, kind: "plan_changed" } });
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe(owner.email);
    expect(mails[0].subject).toBe("Your Kgosi plan changes to Starter on 31 December");
    expect(mails[0].html).toContain("You’re on Starter from 31 December.");
    expect(mails[0].html).toContain(`You changed ${s.name} from the Middle plan to Starter on`);
    expect(mails[0].html).toContain("Until 30 December: Middle");
    expect(mails[0].html).toContain("From 31 December: Starter");
    expect(mails[0].html).toContain(`/dashboard/${s.slug}/settings/plan`);
    expect(mails[0].body).toContain("See your plan:");

    // Picking the same plan again is refused and asks PayFast nothing.
    payfast.calls = [];
    expect(await ownerChangePlan(s.id, "starter", owner)).toEqual({ ok: false, reason: "not_allowed" });
    expect(payfast.calls).toHaveLength(0);
  });

  it("if PayFast refuses, nothing changes and no email goes", async () => {
    const owner = await makeUser("pfno");
    const s = await makeStore("pfno", owner.id);
    payfast.ok = false;
    expect(await ownerChangePlan(s.id, "starter", owner)).toEqual({ ok: false, reason: "payfast" });
    expect((await sub(s.id)).nextPlan).toBeNull();
    expect(await prisma.emailOutbox.count({ where: { storeId: s.id, kind: "plan_changed" } })).toBe(0);
    as(owner);
    const f = new FormData();
    f.set("plan", "starter");
    expect(await outcome(() => changeOwnerPlanAction(s.slug, f))).toBe(`REDIRECT /dashboard/${s.slug}/settings/plan/change/confirm?plan=starter&error=1`);
    // FG-confirm-error, as drawn: the dialog with the red alert under the loss note.
    const err = await html(ConfirmPlanPage({ ...p(s.slug), searchParams: Promise.resolve({ plan: "starter", error: "1" }) }));
    expect(err).toMatch(/You&#x27;ll lose 1 thing[^]*role="alert"[^]*background:#8C2F23;color:#F3EEE4[^]*error[^]*PayFast didn’t accept the change[^]*You’re still on Middle\. Try again in a few minutes\.[^]*Move to Starter[^]*Keep Middle/);
    expect(err).toContain("R1,035 on 31 December");
    expect((await sub(s.id)).nextPlan).toBeNull();
  });

  it("a change that fails after PayFast's answer also shows FG-confirm-error", async () => {
    const owner = await makeUser("failerr");
    const s = await makeStore("failerr", owner.id);
    as(owner);
    globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      payfast.calls.push({ url: String(url), body: String(init?.body ?? "") });
      if (payfast.calls.length === 1) await prisma.storeSubscription.update({ where: { storeId: s.id }, data: { status: "active", paidUntil: new Date(Date.now() + 10 * DAY) } });
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    const f = new FormData();
    f.set("plan", "starter");
    try {
      expect(await outcome(() => changeOwnerPlanAction(s.slug, f))).toBe(`REDIRECT /dashboard/${s.slug}/settings/plan/change/confirm?plan=starter&error=1`);
    } finally {
      globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        payfast.calls.push({ url: String(url), body: String(init?.body ?? "") });
        return new Response("{}", { status: payfast.ok ? 200 : 400 });
      }) as typeof fetch;
    }
  });

  it("no PayFast account set up: nothing changes", async () => {
    const owner = await makeUser("nocreds");
    const s = await makeStore("nocreds", owner.id);
    const mode = process.env.PAYFAST_MODE;
    process.env.PAYFAST_MODE = "off";
    try {
      expect(await ownerChangePlan(s.id, "starter", owner)).toEqual({ ok: false, reason: "payfast" });
    } finally {
      process.env.PAYFAST_MODE = mode;
    }
    expect(payfast.calls).toHaveLength(0);
  });

  it("refuses what can't be picked: Pro, Pay yearly, the store's own plan, a cancelled plan, a missing store", async () => {
    const owner = await makeUser("refuse");
    const s = await makeStore("refuse", owner.id);
    for (const t of ["pro", "yearly", "middle", "", null]) expect(await ownerChangePlan(s.id, t, owner)).toEqual({ ok: false, reason: "not_allowed" });
    const c = await makeStore("refuse-c", owner.id, { status: "cancelled" });
    expect(await ownerChangePlan(c.id, "starter", owner)).toEqual({ ok: false, reason: "not_allowed" });
    expect(await ownerChangePlan("no-such-store", "starter", owner)).toEqual({ ok: false, reason: "not_allowed" });
    expect(payfast.calls).toHaveLength(0);
  });

  it("a paid plan moves up from its next payment", async () => {
    const owner = await makeUser("up");
    const paidUntil = new Date("2027-01-29T22:00:00Z");
    const s = await makeStore("up", owner.id, { plan: "starter", amountCents: 57500, status: "active", paidUntil });
    const res = await ownerChangePlan(s.id, "middle", owner);
    expect(res).toEqual({ ok: true, plan: "middle", from: paidUntil });
    expect(payfast.calls[0].body).toBe("amount=103500");
  });

  it("a cancel landing between PayFast's answer and the save keeps the plan as it is and puts PayFast back", async () => {
    const owner = await makeUser("race");
    const s = await makeStore("race", owner.id);
    let first = true;
    globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      payfast.calls.push({ url: String(url), body: String(init?.body ?? "") });
      if (first) {
        first = false;
        await prisma.storeSubscription.update({ where: { storeId: s.id }, data: { status: "active", paidUntil: new Date(Date.now() + 10 * DAY) } });
      }
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    try {
      expect(await ownerChangePlan(s.id, "starter", owner)).toEqual({ ok: false, reason: "not_allowed" });
    } finally {
      globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        payfast.calls.push({ url: String(url), body: String(init?.body ?? "") });
        return new Response("{}", { status: payfast.ok ? 200 : 400 });
      }) as typeof fetch;
    }
    expect((await sub(s.id)).nextPlan).toBeNull();
    expect(payfast.calls.map((c) => c.body)).toEqual(["amount=57500", "amount=103500"]);
  });

  it("when PayFast won't take the amount back after a race, a failed event goes on the store for the Kgosi CRM", async () => {
    const owner = await makeUser("race2");
    const s = await makeStore("race2", owner.id);
    let calls = 0;
    const restore = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      payfast.calls.push({ url: String(url), body: String(init?.body ?? "") });
      calls += 1;
      if (calls === 1) {
        await prisma.storeSubscription.update({ where: { storeId: s.id }, data: { status: "active", paidUntil: new Date(Date.now() + 10 * DAY) } });
        return new Response("{}", { status: 200 });
      }
      return new Response("{}", { status: 400 });
    }) as typeof fetch;
    try {
      expect(await ownerChangePlan(s.id, "starter", owner)).toEqual({ ok: false, reason: "not_allowed" });
    } finally {
      globalThis.fetch = restore;
    }
    const events = await prisma.paymentEvent.findMany({ where: { refId: s.id } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: "subscription", valid: false, reason: "payfast_amount_restore_failed", payload: { amountCents: 103500 } });
  });

  it("rate limits per person and per store; the action shows the site's own words", async () => {
    const owner = await makeUser("rl");
    const s = await makeStore("rl", owner.id, {}, undefined);
    process.env.RATE_LIMIT = "on";
    try {
      for (let i = 0; i < LIMITS.planChange.limit; i++) await ownerChangePlan(s.id, "pro", owner);
      expect(await ownerChangePlan(s.id, "starter", owner)).toEqual({ ok: false, reason: "too_many" });
      as(owner);
      const f = new FormData();
      f.set("plan", "starter");
      expect(await outcome(() => changeOwnerPlanAction(s.slug, f))).toBe(`REDIRECT /dashboard/${s.slug}/settings/plan/change?limit=1`);
      // Another owner of another store is unaffected; the same store is limited for anyone.
      const other = await makeUser("rl2");
      expect(await ownerChangePlan(s.id, "starter", other)).toEqual({ ok: false, reason: "too_many" });
    } finally {
      delete process.env.RATE_LIMIT;
      if (savedEnv.RATE_LIMIT !== undefined) process.env.RATE_LIMIT = savedEnv.RATE_LIMIT;
    }
    expect((await sub(s.id)).nextPlan).toBeNull();
  });

  it("a cancel drops a waiting change", async () => {
    const owner = await makeUser("cxl");
    const s = await makeStore("cxl", owner.id);
    await ownerChangePlan(s.id, "starter", owner);
    await cancelPlan(s.id, owner.id);
    expect(await sub(s.id)).toMatchObject({ status: "cancelled", nextPlan: null, nextPlanFrom: null });
  });
});

describe("FG-plan-waiting: a change waiting for its day or its payment", () => {
  it("shows the waiting note and the next charge for the new plan, as drawn", async () => {
    const owner = await makeUser("wait");
    const s = await makeStore("wait", owner.id);
    as(owner);
    const before = await html(ChangePlanPage({ ...p(s.slug), searchParams: Promise.resolve({}) }));
    expect(before).not.toContain("Moving to");
    expect(before).toContain("R1,035 on 31 December");
    expect(await ownerChangePlan(s.id, "starter", owner)).toMatchObject({ ok: true });
    const page = await html(ChangePlanPage({ ...p(s.slug), searchParams: Promise.resolve({}) }));
    expect(page).toMatch(
      /role="status" style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start;padding:16px;background:#E5DCCB;color:#1E2A24;border-radius:2px"[^]*schedule[^]*Moving to Starter on 31 December[^]*Starter is R575 a month\. Until then you keep everything in Middle\.[^]*<button type="submit"[^>]*border:1px solid #1E2A24[^>]*>Keep Middle instead<\/button>[^]*Middle plan[^]*Free trial until 30 December\. Then R1,035 a month, charged on PayFast\.[^]*R575 on 31 December, for Starter[^]*Kept by PayFast[^]*Receipts/,
    );
  });

  it("a move up waiting for its payment past its day still shows the note", async () => {
    const owner = await makeUser("waitup");
    const s = await makeStore("waitup", owner.id, { plan: "starter", amountCents: 57500, nextPlan: "middle", nextPlanFrom: new Date(Date.now() - DAY) });
    as(owner);
    const page = await html(ChangePlanPage({ ...p(s.slug), searchParams: Promise.resolve({}) }));
    expect(page).toContain("Moving to Middle on");
    expect(page).toContain("Middle is R1,035 a month. Until then you keep everything in Starter.");
    expect(page).toContain("Keep Starter instead");
  });

  it("Keep Middle instead: PayFast back to Middle's amount first, then the change is taken back", async () => {
    const owner = await makeUser("keep");
    const s = await makeStore("keep", owner.id);
    await ownerChangePlan(s.id, "starter", owner);
    payfast.calls = [];
    as(owner);
    expect(await outcome(() => keepOwnerPlanAction(s.slug))).toBe(`REDIRECT /dashboard/${s.slug}/settings/plan/change`);
    expect(payfast.calls.map((c) => c.body)).toEqual(["amount=103500"]);
    expect(await sub(s.id)).toMatchObject({ plan: "middle", nextPlan: null, nextPlanFrom: null });
    const page = await html(ChangePlanPage({ ...p(s.slug), searchParams: Promise.resolve({}) }));
    expect(page).not.toContain("Moving to");
  });

  it("Keep refuses others, keeps the change if PayFast refuses, and has nothing to take back without one", async () => {
    const owner = await makeUser("keepno");
    const staff = await makeUser("keepno-s");
    const s = await makeStore("keepno", owner.id, {}, staff.id);
    expect(await ownerKeepPlan(s.id, owner)).toEqual({ ok: false, reason: "not_allowed" });
    await ownerChangePlan(s.id, "starter", owner);
    as(staff);
    expect(await outcome(() => keepOwnerPlanAction(s.slug))).not.toMatch(/plan\/change$/);
    payfast.ok = false;
    expect(await ownerKeepPlan(s.id, owner)).toEqual({ ok: false, reason: "payfast" });
    expect((await sub(s.id)).nextPlan).toBe("starter");
    const mode = process.env.PAYFAST_MODE;
    process.env.PAYFAST_MODE = "off";
    try {
      expect(await ownerKeepPlan(s.id, owner)).toEqual({ ok: false, reason: "payfast" });
    } finally {
      process.env.PAYFAST_MODE = mode;
    }
    expect(await ownerKeepPlan("no-such-store", owner)).toEqual({ ok: false, reason: "not_allowed" });
  });

  it("Keep is rate limited with the change, and a change landing in between puts PayFast back", async () => {
    const owner = await makeUser("keeprl");
    const s = await makeStore("keeprl", owner.id);
    await ownerChangePlan(s.id, "starter", owner);
    process.env.RATE_LIMIT = "on";
    try {
      for (let i = 0; i < LIMITS.planChange.limit; i++) await ownerChangePlan(s.id, "pro", owner);
      expect(await ownerKeepPlan(s.id, owner)).toEqual({ ok: false, reason: "too_many" });
      as(owner);
      expect(await outcome(() => keepOwnerPlanAction(s.slug))).toBe(`REDIRECT /dashboard/${s.slug}/settings/plan/change?limit=1`);
    } finally {
      delete process.env.RATE_LIMIT;
      if (savedEnv.RATE_LIMIT !== undefined) process.env.RATE_LIMIT = savedEnv.RATE_LIMIT;
    }
    resetRateLimits();
    payfast.calls = [];
    globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      payfast.calls.push({ url: String(url), body: String(init?.body ?? "") });
      if (payfast.calls.length === 1) await prisma.storeSubscription.update({ where: { storeId: s.id }, data: { nextPlan: "middle" } });
      if (payfast.calls.length === 2) return new Response("{}", { status: 400 });
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    try {
      expect(await ownerKeepPlan(s.id, owner)).toEqual({ ok: false, reason: "not_allowed" });
    } finally {
      globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        payfast.calls.push({ url: String(url), body: String(init?.body ?? "") });
        return new Response("{}", { status: payfast.ok ? 200 : 400 });
      }) as typeof fetch;
    }
    expect(payfast.calls.map((c) => c.body)).toEqual(["amount=103500", "amount=103500"]);
  });
});

describe("only PayFast's verified notice makes the new plan the store's", () => {
  const valid: Fetcher = vi.fn(async () => ({ ok: true, text: async () => "VALID" }));
  const invalid: Fetcher = vi.fn(async () => ({ ok: true, text: async () => "INVALID" }));
  const pairsFor = (storeId: string, amount: string, pf: string, pass = PLATFORM.pass): Array<[string, string]> => {
    const pairs: Array<[string, string]> = [
      ["m_payment_id", `s_${storeId}`],
      ["pf_payment_id", pf],
      ["payment_status", "COMPLETE"],
      ["item_name", "Kgosi plan"],
      ["amount_gross", amount],
      ["merchant_id", PLATFORM.id],
    ];
    const sig = createHash("md5").update(`${paramString(pairs)}&passphrase=${pfEncode(pass)}`).digest("hex");
    return [...pairs, ["signature", sig]];
  };

  it("an unverified notice changes nothing; the verified one at the new price switches the plan and keeps the payment", async () => {
    const owner = await makeUser("itn");
    const s = await makeStore("itn", owner.id);
    await ownerChangePlan(s.id, "starter", owner);
    const pf = String(7_100_000_000 + Math.floor(Math.random() * 1e8));

    expect(await handleItn(pairsFor(s.id, "575.00", pf), { fetcher: invalid })).toMatchObject({ valid: false });
    expect(await handleItn(pairsFor(s.id, "575.00", pf, "wrong"), { fetcher: valid })).toMatchObject({ valid: false });
    expect(await handleItn(pairsFor(s.id, "1.00", pf), { fetcher: valid })).toMatchObject({ valid: false, reason: "wrong_amount" });
    expect(await sub(s.id)).toMatchObject({ plan: "middle", status: "trialing", nextPlan: "starter" });
    expect(await prisma.planPayment.count({ where: { storeId: s.id } })).toBe(0);

    expect(await handleItn(pairsFor(s.id, "575.00", pf), { fetcher: valid })).toMatchObject({ valid: true, applied: "charge_succeeded" });
    expect(await sub(s.id)).toMatchObject({ plan: "starter", amountCents: 57500, status: "active", nextPlan: null, nextPlanFrom: null });
    const pays = await prisma.planPayment.findMany({ where: { storeId: s.id } });
    expect(pays).toHaveLength(1);
    expect(pays[0]).toMatchObject({ plan: "starter", amountCents: 57500 });
  });

  it("a late notice at the old price is still kept as the old plan and leaves the change waiting", async () => {
    const owner = await makeUser("late");
    const s = await makeStore("late", owner.id, { status: "active", paidUntil: new Date(Date.now() + 20 * DAY) });
    await ownerChangePlan(s.id, "starter", owner);
    const pf = String(7_200_000_000 + Math.floor(Math.random() * 1e8));
    expect(await handleItn(pairsFor(s.id, "1035.00", pf), { fetcher: valid })).toMatchObject({ valid: true, applied: "charge_succeeded" });
    expect(await sub(s.id)).toMatchObject({ plan: "middle", nextPlan: "starter" });
    expect((await prisma.planPayment.findFirstOrThrow({ where: { storeId: s.id } })).plan).toBe("middle");
  });
});

describe("a move up waits for its verified payment; a move down goes by date", () => {
  const valid: Fetcher = vi.fn(async () => ({ ok: true, text: async () => "VALID" }));
  const notice = (storeId: string, amount: string, pf: string, status = "COMPLETE"): Array<[string, string]> => {
    const pairs: Array<[string, string]> = [
      ["m_payment_id", `s_${storeId}`],
      ["pf_payment_id", pf],
      ["payment_status", status],
      ["item_name", "Kgosi plan"],
      ["amount_gross", amount],
      ["merchant_id", PLATFORM.id],
    ];
    const sig = createHash("md5").update(`${paramString(pairs)}&passphrase=${pfEncode(PLATFORM.pass)}`).digest("hex");
    return [...pairs, ["signature", sig]];
  };
  const pfId = () => String(7_300_000_000 + Math.floor(Math.random() * 1e8));
  const limitOf = async (storeId: string) => planInForce(await sub(storeId)).productLimit;

  it("a move up whose payment never arrives keeps the old plan's limits after its first day", async () => {
    const owner = await makeUser("upnone");
    const s = await makeStore("upnone", owner.id, { plan: "starter", amountCents: 57500, status: "active", nextPlan: "middle", nextPlanFrom: new Date(Date.now() - 3 * DAY) });
    expect(await limitOf(s.id)).toBe(150);
    expect(await sub(s.id)).toMatchObject({ plan: "starter", nextPlan: "middle" });
  });

  it("a move up whose payment fails keeps the old plan's limits; the verified payment then switches it", async () => {
    const owner = await makeUser("upfail");
    const s = await makeStore("upfail", owner.id, { plan: "starter", amountCents: 57500, status: "active", nextPlan: "middle", nextPlanFrom: new Date(Date.now() - DAY) });
    // Since step 2, a failed notice is recorded as a failed charge (OS-plan-failed); it never moves the plan.
    expect(await handleItn(notice(s.id, "1035.00", pfId(), "FAILED"), { fetcher: valid })).toMatchObject({ valid: true, applied: "charge_failed" });
    expect(await limitOf(s.id)).toBe(150);
    expect(await sub(s.id)).toMatchObject({ plan: "starter", nextPlan: "middle" });
    expect(await prisma.planPayment.count({ where: { storeId: s.id } })).toBe(0);

    expect(await handleItn(notice(s.id, "1035.00", pfId()), { fetcher: valid })).toMatchObject({ valid: true, applied: "charge_succeeded" });
    expect(await sub(s.id)).toMatchObject({ plan: "middle", amountCents: 103500, nextPlan: null });
    expect(await limitOf(s.id)).toBe(500);
  });

  it("a move down takes effect by date, before any notice", async () => {
    const owner = await makeUser("down");
    const s = await makeStore("down", owner.id, { status: "active", nextPlan: "starter", nextPlanFrom: new Date(Date.now() - DAY) });
    expect(await limitOf(s.id)).toBe(150);
    const before = await makeStore("down2", owner.id, { status: "active", nextPlan: "starter", nextPlanFrom: new Date(Date.now() + DAY) });
    expect(await limitOf(before.id)).toBe(500);
  });

  it("a verified notice at the old price that arrives after the switch is still kept, for the old plan's month", async () => {
    const owner = await makeUser("lateafter");
    const s = await makeStore("lateafter", owner.id, { status: "active", paidUntil: new Date(Date.now() + 20 * DAY) });
    await ownerChangePlan(s.id, "starter", owner);
    expect(await handleItn(notice(s.id, "575.00", pfId()), { fetcher: valid })).toMatchObject({ valid: true, applied: "charge_succeeded" });
    const switched = await sub(s.id);
    expect(switched).toMatchObject({ plan: "starter", amountCents: 57500, nextPlan: null, previousPlan: "middle", previousAmountCents: 103500 });
    const newMonth = await prisma.planPayment.findFirstOrThrow({ where: { storeId: s.id, plan: "starter" } });
    expect(switched.previousPlanUntil).toEqual(newMonth.periodStart);

    const late = pfId();
    expect(await handleItn(notice(s.id, "1035.00", late), { fetcher: valid })).toMatchObject({ valid: true, applied: "charge_succeeded" });
    const kept = await prisma.planPayment.findUniqueOrThrow({ where: { pfPaymentId: late } });
    expect(kept).toMatchObject({ plan: "middle", amountCents: 103500, refundDue: false });
    expect(kept.periodEnd).toEqual(newMonth.periodStart);
    expect(kept.periodStart.getTime()).toBeLessThan(newMonth.periodStart.getTime());
    expect(await sub(s.id)).toMatchObject({ plan: "starter", amountCents: 57500, paidUntil: switched.paidUntil });
    // Told twice, it is kept once; any other amount is still refused.
    await handleItn(notice(s.id, "1035.00", late), { fetcher: valid });
    expect(await prisma.planPayment.count({ where: { storeId: s.id } })).toBe(2);
    expect(await handleItn(notice(s.id, "1.00", pfId()), { fetcher: valid })).toMatchObject({ valid: false, reason: "wrong_amount" });
  });
});

describe("the product limit follows the new plan", () => {
  it("from the first day: adding stops at 150, and the store shows only the first 150", async () => {
    const owner = await makeUser("lim");
    const s = await makeStore("lim", owner.id, { nextPlan: "starter", nextPlanFrom: new Date(Date.now() - DAY) });
    const rows = Array.from({ length: 151 }, (_, i) => ({
      storeId: s.id,
      slug: `p-${i}`,
      name: `Product ${i}`,
      priceCents: 1000,
      stock: 1,
      active: true,
      sortOrder: i,
    }));
    await prisma.storeProduct.createMany({ data: rows });
    const shown = await activeProducts(s.id);
    expect(shown).toHaveLength(150);
    expect(shown.some((x) => x.slug === "p-150")).toBe(false);
    expect(await activeProduct(s.id, "p-150")).toBeNull();
    expect((await activeProduct(s.id, "p-0"))?.slug).toBe("p-0");
    expect((await shownProductIds(s.id))?.size).toBe(150);
    const full = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } });
    const res = await createProduct({ id: s.id, subscription: full }, { name: "One more", price: "100", stock: "1" } as never);
    expect(res.ok).toBe(false);
    expect((res as { message?: string }).message).toContain("Starter plan allows up to 150 products");
  });

  it("before the first day, Middle's 500 still applies; a store with no limit isn't capped", async () => {
    const owner = await makeUser("lim2");
    const s = await makeStore("lim2", owner.id, { nextPlan: "starter", nextPlanFrom: new Date(Date.now() + DAY) });
    await prisma.storeProduct.createMany({
      data: Array.from({ length: 151 }, (_, i) => ({ storeId: s.id, slug: `q-${i}`, name: `Q ${i}`, priceCents: 1000, stock: 1, active: true, sortOrder: i })),
    });
    expect(await activeProducts(s.id)).toHaveLength(151);
    expect(await shownProductIds(s.id)).not.toBeNull();
    const pro = await makeStore("lim3", owner.id, { plan: "pro", amountCents: 172500 });
    expect(await shownProductIds(pro.id)).toBeNull();
    expect(await activeProduct(pro.id, "none")).toBeNull();
  });
});
