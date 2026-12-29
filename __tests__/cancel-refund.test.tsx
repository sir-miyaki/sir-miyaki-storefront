// The owner's cancel and refund steps on /dashboard/<slug>/billing (designs
// FH-start, FH-reason, FH-confirm, FH-done, FH-refund, FH-refund-sent, and
// FP-billing's "Ask for a refund" box): the words as drawn, the flow from one
// step to the next, who may use it, and what is recorded. No money moves.
// Runs against the test database; every row made here carries a random
// suffix and is removed in afterAll.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { render, screen, cleanup, within } from "@testing-library/react";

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
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/dashboard",
}));

import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import BillingPage from "@/app/dashboard/[slug]/billing/page";
import { Payments } from "@/app/dashboard/[slug]/settings/plan/payments";
import { cancelPlanAction, cancelReasonAction, requestRefundAction } from "@/app/dashboard/actions";
import {
  CANCEL_REASONS,
  NOTE_MAX,
  cancelEmailQueued,
  cleanNote,
  cleanReason,
  confirmText,
  ON_HOLD_NOW,
  doneText,
  parseStep,
  refundablePayments,
  requestRefund,
} from "@/lib/dashboard/cancel-refund";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const DAY = 86_400_000;
const storeIds: string[] = [];
const userIds: string[] = [];
let pfSeq = Math.floor(Math.random() * 1e9);
const pfId = () => String(7_000_000_000 + ++pfSeq);

async function makeUser(tag: string, name = "Amahle") {
  const id = `cr-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name, role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name, role: "member" };
}

async function makeStore(tag: string, owner: string, sub: Record<string, unknown> | null, staff?: string) {
  const store = await prisma.store.create({
    data: {
      slug: `cr-${tag}-${SUFFIX}`,
      name: `Cr ${tag}`,
      members: { create: [{ userId: owner, role: "owner" }, ...(staff ? [{ userId: staff, role: "staff" }] : [])] },
      subscription: sub
        ? {
            create: {
              plan: "middle",
              status: "trialing",
              amountCents: 103500,
              trialEndsAt: new Date(Date.now() + 5 * DAY),
              cardAddedAt: new Date(Date.now() - 9 * DAY),
              ...sub,
            },
          }
        : undefined,
    },
  });
  storeIds.push(store.id);
  return store;
}

async function pay(storeId: string, paidAt: Date, extra: Record<string, unknown> = {}) {
  const periodStart = new Date(paidAt.getTime() - 4 * 3_600_000);
  return prisma.planPayment.create({
    data: { storeId, plan: "middle", amountCents: 103500, periodStart, periodEnd: new Date(periodStart.getTime() + 30 * DAY), paidAt, pfPaymentId: pfId(), ...extra },
  });
}

const billing = async (slug: string, search: Record<string, string> = {}) =>
  (await BillingPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(search) })) as ReactElement;
const html = async (slug: string, search: Record<string, string> = {}) => renderToStaticMarkup(await billing(slug, search));
const show = async (slug: string, search: Record<string, string> = {}) => render(await billing(slug, search));

const outcome = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return "done";
  } catch (e) {
    return (e as Error).message;
  }
};

function formOf(values: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}

beforeAll(() => resetRateLimits());
afterEach(() => {
  cleanup();
  delete process.env.RATE_LIMIT;
  resetRateLimits();
});
afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  session.current = null;
});

describe("the pure helpers", () => {
  it("reads only the known steps, answers and capped notes", () => {
    expect(parseStep("start")).toBe("start");
    expect(parseStep("refund-sent")).toBe("refund-sent");
    expect(parseStep("delete")).toBeNull();
    expect(parseStep(["start"])).toBeNull();
    expect(parseStep(undefined)).toBeNull();
    expect(CANCEL_REASONS.map(([, label]) => label)).toEqual(["It costs too much", "I'm not selling enough yet", "Something didn't work", "Another reason"]);
    expect(cleanReason("sales")).toBe("sales");
    expect(cleanReason("hack")).toBeNull();
    expect(cleanReason(null)).toBeNull();
    expect(cleanNote("  hi  ")).toBe("hi");
    expect(cleanNote("x".repeat(NOTE_MAX + 50))).toHaveLength(NOTE_MAX);
    expect(cleanNote(42)).toBe("");
  });

  const now = new Date("2026-12-28T10:00:00Z");
  const trial = {
    plan: "middle",
    status: "trialing",
    cardAddedAt: new Date("2026-12-16T09:00:00Z"),
    trialEndsAt: new Date("2026-12-30T22:00:00Z"),
    createdAt: new Date("2026-12-16T09:00:00Z"),
    paidUntil: null,
  };

  it("words FH-confirm as drawn for a trial, and the undrawn cases from approved lines", () => {
    expect(confirmText(trial, now)).toEqual({
      heading: "Cancel your Middle plan?",
      line: "You're still in your free trial, so nothing will be charged. Your store goes on hold on 31 December. Nothing is deleted.",
    });
    const paid = { ...trial, status: "active", trialEndsAt: new Date("2026-11-30T22:00:00Z"), paidUntil: new Date("2027-01-01T22:00:00Z") };
    // FH-confirm-paid.
    expect(confirmText(paid, now).line).toBe("No more money is taken. Your store stays open until 1 January, the end of the month you paid for, then goes on hold. Nothing is deleted.");
    expect(confirmText({ ...trial, cardAddedAt: null }, now).line).toMatch(/^No card is on file yet/);
    expect(confirmText({ ...paid, paidUntil: null }, now).line).toBe("Cancelling stops all future charges, and shoppers can no longer order from your store.");
  });

  it("words FH-done as drawn, with the email line only when the email was queued", () => {
    const cancelled = { ...trial, status: "cancelled" };
    expect(doneText(cancelled, true, now)).toBe("Your store stays open until 30 December, then goes on hold. We emailed you a note of this.");
    expect(doneText(cancelled, false, now)).toBe("Your store stays open until 30 December, then goes on hold.");
    expect(doneText({ ...cancelled, trialEndsAt: new Date("2026-12-01T00:00:00Z") }, false, now)).toBe("Your store no longer takes orders.");
    expect(doneText({ ...cancelled, cardAddedAt: null }, false, now)).toBe("No card was added, so nothing was charged, and your store doesn't take orders.");
  });

  it("words FH-done-pending as drawn when PayFast hasn't confirmed, without the email line", () => {
    const cancelled = { ...trial, status: "cancelled" };
    expect(doneText(cancelled, true, now, true)).toBe(
      "We’ve asked PayFast to stop your payments. Your store stays open until 30 December, then goes on hold. We’ll email you once PayFast confirms.",
    );
  });

  it("says the store is on hold now once the paid month has ended (approved 29 Dec)", () => {
    const ended = { ...trial, status: "cancelled", trialEndsAt: new Date("2026-11-01T00:00:00Z"), paidUntil: new Date("2026-12-27T22:00:00Z") };
    expect(doneText(ended, true, now)).toBe(ON_HOLD_NOW);
    expect(ON_HOLD_NOW).toBe("Your plan is cancelled, and your store is on hold now, because the month you paid for has ended.");
    // PayFast pending doesn't change it: there's nothing left open.
    expect(doneText(ended, false, now, true)).toBe(ON_HOLD_NOW);
  });
});

describe("who may use it", () => {
  it("is the store's owners only, on every step and every action", async () => {
    const owner = await makeUser("w-owner");
    const staff = await makeUser("w-staff");
    const stranger = await makeUser("w-stranger");
    const s = await makeStore("who", owner.id, {}, staff.id);
    const p = await pay(s.id, new Date(Date.now() - 2 * DAY));
    for (const who of [staff, stranger]) {
      session.current = { user: who };
      for (const step of ["start", "reason", "confirm", "done", "refund", "refund-sent"]) expect(await outcome(() => html(s.slug, { step }))).toBe("NOT_FOUND");
      expect(await outcome(() => cancelReasonAction(s.slug, formOf({ reason: "price" })))).toBe("NOT_FOUND");
      expect(await outcome(() => cancelPlanAction(s.slug, new FormData()))).toBe("NOT_FOUND");
      expect(await outcome(() => requestRefundAction(s.slug, formOf({ payment: String(p.number) })))).toBe("NOT_FOUND");
    }
    session.current = null;
    expect(await outcome(() => html(s.slug, { step: "start" }))).toMatch(/^REDIRECT \/signin/);
    expect(await outcome(() => cancelPlanAction(s.slug, new FormData()))).toMatch(/^REDIRECT \/signin/);
    expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } })).status).toBe("trialing");
    expect(await prisma.planRefundRequest.count({ where: { storeId: s.id } })).toBe(0);
  });

  it("can't ask a refund for another store's payment", async () => {
    const owner = await makeUser("x-owner");
    const mine = await makeStore("x-mine", owner.id, {});
    const theirs = await makeStore("x-theirs", (await makeUser("x-other")).id, {});
    const p = await pay(theirs.id, new Date(Date.now() - DAY));
    session.current = { user: owner };
    expect(await outcome(() => requestRefundAction(mine.slug, formOf({ payment: String(p.number) })))).toBe(`REDIRECT /dashboard/${mine.slug}/billing?step=refund`);
    expect(await prisma.planRefundRequest.count({ where: { paymentId: p.id } })).toBe(0);
  });

  it("limits how often the steps can be sent", async () => {
    process.env.RATE_LIMIT = "on";
    const owner = await makeUser("rl-owner");
    const s = await makeStore("rl", owner.id, {});
    const p = await pay(s.id, new Date(Date.now() - DAY));
    session.current = { user: owner };
    for (let i = 0; i < 10; i++) await outcome(() => cancelReasonAction(s.slug, formOf({ reason: "price" })));
    expect(await outcome(() => cancelPlanAction(s.slug, new FormData()))).toBe(`REDIRECT /dashboard/${s.slug}/billing?cancel=failed`);
    expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } })).status).toBe("trialing");
    for (let i = 0; i < 5; i++) await outcome(() => requestRefundAction(s.slug, formOf({ payment: "0" })));
    expect(await outcome(() => requestRefundAction(s.slug, formOf({ payment: String(p.number) })))).toBe(`REDIRECT /dashboard/${s.slug}/billing?step=refund`);
    expect(await prisma.planRefundRequest.count({ where: { storeId: s.id } })).toBe(0);
  });
});

describe("cancelling, step by step", () => {
  it("fetched presses answer with the next step's address, so a remounted form still lands there", async () => {
    const owner = await makeUser("f-owner");
    const s = await makeStore("fetch", owner.id, {});
    session.current = { user: owner };
    call.fetched = true;
    try {
      expect(await cancelReasonAction(s.slug, formOf({ reason: "price" }))).toEqual({ target: `/dashboard/${s.slug}/billing?step=confirm` });
      expect(await requestRefundAction(s.slug, formOf({ payment: "999999" }))).toEqual({ target: `/dashboard/${s.slug}/billing?step=refund` });
    } finally {
      call.fetched = false;
    }
  });

  it("FH-start lists what happens, with Continue to cancel and Keep my plan", async () => {
    const owner = await makeUser("s-owner");
    const s = await makeStore("start", owner.id, {});
    session.current = { user: owner };
    await show(s.slug, { step: "start" });
    expect(screen.getByRole("heading", { level: 1, name: "Plan" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Plan", current: "page" })).toHaveAttribute("href", `/dashboard/${s.slug}/settings/plan`);
    expect(screen.getByRole("heading", { name: "Cancel your plan" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(
      expect.arrayContaining([
        "You won't be charged again.",
        "Your store stays open until the end of the month you paid for.",
        "After that it goes on hold. Shoppers can't see it, and nothing is deleted.",
        "You can come back and reopen it at any time.",
      ]),
    );
    expect(screen.getByRole("link", { name: "Continue to cancel" })).toHaveAttribute("href", `/dashboard/${s.slug}/billing?step=reason`);
    expect(screen.getByRole("link", { name: "Keep my plan" })).toHaveAttribute("href", `/dashboard/${s.slug}/settings/plan`);
    // The back link (its arrow is hidden from screen readers) and the tab.
    expect(screen.getAllByRole("link", { name: "Plan" }).map((a) => a.getAttribute("href"))).toEqual([`/dashboard/${s.slug}/settings/plan`, `/dashboard/${s.slug}/settings/plan`]);
  });

  it("FH-reason is optional and keeps the answer for the Kgosi team, then opens FH-confirm", async () => {
    const owner = await makeUser("r-owner");
    const s = await makeStore("reason", owner.id, {});
    session.current = { user: owner };
    await show(s.slug, { step: "reason" });
    expect(screen.getByRole("heading", { name: "Why are you leaving?" })).toBeInTheDocument();
    expect(screen.getByText("Optional. It helps us improve Kgosi.")).toBeInTheDocument();
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(4);
    expect(radios.every((r) => !(r as HTMLInputElement).checked)).toBe(true);
    expect(screen.getByRole("textbox", { name: "Anything else?" })).toHaveAttribute("maxlength", String(NOTE_MAX));
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cancel" })).toHaveAttribute("href", `/dashboard/${s.slug}/billing?step=start`);
    const confirm = `REDIRECT /dashboard/${s.slug}/billing?step=confirm`;
    expect(await outcome(() => cancelReasonAction(s.slug, formOf({ reason: "sales", note: "  Quiet month  " })))).toBe(confirm);
    let sub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } });
    expect([sub.cancelReason, sub.cancelNote, sub.status]).toEqual(["sales", "Quiet month", "trialing"]);
    expect(await outcome(() => cancelReasonAction(s.slug, formOf({ reason: "nonsense" })))).toBe(confirm);
    sub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } });
    expect([sub.cancelReason, sub.cancelNote]).toEqual([null, null]);
  });

  it("FH-confirm, then the cancel: PayFast's cancel as today, open to the end of the trial, then FH-done", async () => {
    const owner = await makeUser("c-owner");
    const s = await makeStore("confirm", owner.id, {});
    session.current = { user: owner };
    await show(s.slug, { step: "confirm" });
    const dialog = screen.getByRole("dialog", { name: "Cancel your Middle plan?" });
    expect(within(dialog).getByText(/^You're still in your free trial, so nothing will be charged\. Your store goes on hold on \d+ \w+\. Nothing is deleted\.$/)).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Close" })).toHaveAttribute("href", `/dashboard/${s.slug}/settings/plan`);
    // The Plan card shows behind the dialog.
    expect(screen.getByRole("heading", { name: "Free trial" })).toBeInTheDocument();
    cleanup();
    expect(await outcome(() => cancelPlanAction(s.slug))).toBe(`REDIRECT /dashboard/${s.slug}/billing?step=done&pf=1`);
    const sub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } });
    expect(sub.status).toBe("cancelled");
    expect((await prisma.store.findUniqueOrThrow({ where: { id: s.id } })).status).toBe("open");
    // The cancel steps are gone once cancelled.
    for (const step of ["start", "reason", "confirm"]) expect(await outcome(() => html(s.slug, { step }))).toBe(`REDIRECT /dashboard/${s.slug}/billing`);
    // A trial cancel queues EM-plan-cancelled-trial, so FH-done says so too.
    expect(await cancelEmailQueued(s.id, sub.cancelledAt)).toBe(true);
    expect(await prisma.emailOutbox.count({ where: { storeId: s.id, kind: "plan_cancelled_trial" } })).toBeGreaterThan(0);
    await show(s.slug, { step: "done", pf: "1" });
    expect(screen.getByRole("status")).toHaveTextContent(/Your plan is cancelledYour store stays open until \d+ \w+, then goes on hold\. We emailed you a note of this\.$/);
    expect(screen.getByRole("heading", { name: "Changed your mind?" })).toBeInTheDocument();
    expect(screen.getByText("You can reopen your store with the same products and orders at any time.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Reopen my store" })).toBeInTheDocument();
    // No payment yet, so no refund box.
    expect(screen.queryByRole("heading", { name: "Paid in the last 30 days?" })).toBeNull();
    expect(screen.queryByText(/PayFast didn't confirm/)).toBeNull();
    cleanup();
    await show(s.slug, { step: "done", pf: "0" });
    // FH-done-pending: the drawn line replaces the green note's text.
    expect(screen.getByRole("status")).toHaveTextContent(
      /Your plan is cancelledWe’ve asked PayFast to stop your payments\. Your store stays open until \d+ \w+, then goes on hold\. We’ll email you once PayFast confirms\.$/,
    );
    expect(screen.queryByText(/PayFast didn't confirm/)).toBeNull();
    // Reopen my store opens the Plan page (approved 29 Dec).
    expect(screen.getByRole("link", { name: "Reopen my store" })).toHaveAttribute("href", `/dashboard/${s.slug}/settings/plan`);
  });

  it("FH-done says the email went for a paid month, and offers the refund box", async () => {
    const owner = await makeUser("d-owner");
    const paidAt = new Date(Date.now() - 3 * DAY);
    const s = await makeStore("done", owner.id, { status: "active", trialEndsAt: new Date(Date.now() - 4 * DAY), paidUntil: new Date(Date.now() + 27 * DAY) });
    await pay(s.id, paidAt);
    session.current = { user: owner };
    await show(s.slug, { step: "confirm" });
    expect(screen.getByRole("dialog")).toHaveTextContent(/No more money is taken\. Your store stays open until \d+ \w+, the end of the month you paid for, then goes on hold\. Nothing is deleted\./);
    cleanup();
    await cancelPlanAction(s.slug).catch(() => undefined);
    const sub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } });
    expect(await cancelEmailQueued(s.id, sub.cancelledAt)).toBe(true);
    expect(await cancelEmailQueued(s.id, null)).toBe(false);
    await show(s.slug, { step: "done" });
    expect(screen.getByRole("status")).toHaveTextContent(/We emailed you a note of this\.$/);
    expect(screen.getByRole("heading", { name: "Paid in the last 30 days?" })).toBeInTheDocument();
    expect(screen.getByText("You can ask for a refund of a plan charge within 30 days of paying it.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ask for a refund" })).toHaveAttribute("href", `/dashboard/${s.slug}/billing?step=refund`);
  });

  it("sends steps that don't fit the plan back to billing", async () => {
    const owner = await makeUser("b-owner");
    const comp = await makeStore("b-comp", owner.id, { complimentary: true });
    const none = await makeStore("b-none", owner.id, null);
    const live = await makeStore("b-live", owner.id, {});
    session.current = { user: owner };
    for (const s of [comp, none]) expect(await outcome(() => html(s.slug, { step: "start" }))).toBe(`REDIRECT /dashboard/${s.slug}/billing`);
    expect(await outcome(() => html(live.slug, { step: "done" }))).toBe(`REDIRECT /dashboard/${live.slug}/billing`);
    // An unknown step is just the billing page, with Cancel my plan opening FH-start.
    await show(live.slug, { step: "nope" });
    expect(screen.getByRole("link", { name: "Cancel my plan" })).toHaveAttribute("href", `/dashboard/${live.slug}/billing?step=start`);
  });
});

describe("asking for a refund", () => {
  it("lists only payments from the last 30 days not yet asked for, newest picked", async () => {
    const owner = await makeUser("l-owner");
    const s = await makeStore("list", owner.id, { status: "active" });
    const newer = await pay(s.id, new Date(Date.now() - 2 * DAY));
    await pay(s.id, new Date(Date.now() - 20 * DAY));
    await pay(s.id, new Date(Date.now() - 31 * DAY));
    await pay(s.id, new Date(Date.now() - 5 * DAY), { refundDue: true });
    const options = await refundablePayments(s.id);
    expect(options).toHaveLength(2);
    expect(options[0].number).toBe(newer.number);
    expect(options[0].label).toMatch(/^R1,035 on \d+ \w+$/);
    expect(options[0].detail).toMatch(/^Middle plan, \w+$/);
    session.current = { user: owner };
    await show(s.slug, { step: "refund" });
    expect(screen.getByRole("heading", { name: "Ask for a refund" })).toBeInTheDocument();
    expect(screen.getByText("For a plan charge in the last 30 days.")).toBeInTheDocument();
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios.map((r) => [r.value, r.checked])).toEqual([
      [String(newer.number), true],
      [String(options[1].number), false],
    ]);
    expect(screen.getByRole("textbox", { name: "Why are you asking?" })).toHaveAttribute("maxlength", String(NOTE_MAX));
    expect(screen.getByRole("button", { name: "Send request" })).toBeInTheDocument();
    // From an active plan, back and Cancel go to the Plan tab.
    expect(screen.getByRole("link", { name: "Cancel" })).toHaveAttribute("href", `/dashboard/${s.slug}/settings/plan`);
  });

  it("records the request, queues EM-refund-asked to that owner, and shows FH-refund-sent; no money moves", async () => {
    const owner = await makeUser("q-owner", "Amahle Dlamini");
    const s = await makeStore("ask", owner.id, { status: "cancelled", cancelledAt: new Date() });
    const p = await pay(s.id, new Date(Date.now() - DAY));
    session.current = { user: owner };
    expect(await outcome(() => html(s.slug, { step: "refund-sent" }))).toBe(`REDIRECT /dashboard/${s.slug}/billing`);
    expect(await outcome(() => requestRefundAction(s.slug, formOf({ payment: String(p.number), reason: "I closed the store early in December." })))).toBe(
      `REDIRECT /dashboard/${s.slug}/billing?step=refund-sent`,
    );
    const req = await prisma.planRefundRequest.findUniqueOrThrow({ where: { paymentId: p.id } });
    expect([req.storeId, req.requestedBy, req.reason]).toEqual([s.id, owner.id, "I closed the store early in December."]);
    const mail = await prisma.emailOutbox.findMany({ where: { storeId: s.id, kind: "refund_asked" } });
    expect(mail.map((m) => m.to)).toEqual([owner.email]);
    expect((await prisma.planPayment.findUniqueOrThrow({ where: { id: p.id } })).refundDue).toBe(false);
    await show(s.slug, { step: "refund-sent" });
    expect(screen.getByRole("status")).toHaveTextContent("Refund request sentKgosi replies by email within 2 working days. Approved refunds go back to your card through PayFast.");
    // From a cancelled plan, Back to plan returns to FH-done.
    expect(screen.getByRole("link", { name: "Back to plan" })).toHaveAttribute("href", `/dashboard/${s.slug}/billing?step=done`);
    cleanup();
    // Asked once: it's gone from the list, a second ask is refused, and FH-refund-none shows.
    expect(await outcome(() => requestRefundAction(s.slug, formOf({ payment: String(p.number) })))).toBe(`REDIRECT /dashboard/${s.slug}/billing?step=refund`);
    await show(s.slug, { step: "refund" });
    expect(screen.getByRole("heading", { level: 2, name: "Ask for a refund" })).toBeInTheDocument();
    expect(screen.getByText("For a plan charge in the last 30 days.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Nothing to refund" })).toBeInTheDocument();
    expect(screen.getByText("You haven’t paid for a plan in the last 30 days, or those payments are already refunded.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to plan" })).toHaveAttribute("href", `/dashboard/${s.slug}/billing?step=done`);
    expect(screen.queryByRole("button", { name: "Send request" })).toBeNull();
    cleanup();
    expect(await prisma.planRefundRequest.count({ where: { storeId: s.id } })).toBe(1);
  });

  it("refuses bad numbers, old payments and payments Kgosi already owes back", async () => {
    const owner = await makeUser("n-owner");
    const s = await makeStore("bad", owner.id, { status: "active" });
    const old = await pay(s.id, new Date(Date.now() - 40 * DAY));
    const due = await pay(s.id, new Date(Date.now() - DAY), { refundDue: true });
    const who = { id: owner.id, email: owner.email, name: owner.name };
    expect(await requestRefund(s.id, 0, who, "")).toEqual({ ok: false, reason: "not_found" });
    expect(await requestRefund(s.id, 999_999_999, who, "")).toEqual({ ok: false, reason: "not_found" });
    expect(await requestRefund(s.id, old.number, who, "")).toEqual({ ok: false, reason: "too_late" });
    expect(await requestRefund(s.id, due.number, who, "")).toEqual({ ok: false, reason: "asked" });
    session.current = { user: owner };
    expect(await outcome(() => requestRefundAction(s.slug, formOf({ payment: "12abc" })))).toBe(`REDIRECT /dashboard/${s.slug}/billing?step=refund`);
    expect(await prisma.planRefundRequest.count({ where: { storeId: s.id } })).toBe(0);
  });

  it("keeps the request when the email can't be queued", async () => {
    const owner = await makeUser("e-owner");
    const s = await makeStore("mailfail", owner.id, { status: "active" });
    const p = await pay(s.id, new Date(Date.now() - DAY));
    const spy = vi.spyOn(prisma.emailOutbox, "createMany").mockRejectedValueOnce(new Error("db down"));
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await requestRefund(s.id, p.number, { id: owner.id, email: owner.email, name: owner.name }, "")).toEqual({ ok: true });
    expect(await prisma.planRefundRequest.count({ where: { paymentId: p.id } })).toBe(1);
    spy.mockRestore();
    err.mockRestore();
  });

  it("shows FP-billing's Ask for a refund box on the Plan tab only while a payment can be refunded", async () => {
    const owner = await makeUser("p-owner");
    const s = await makeStore("plantab", owner.id, { status: "active" });
    await pay(s.id, new Date(Date.now() - 40 * DAY));
    let out = renderToStaticMarkup((await Payments({ storeId: s.id, slug: s.slug, trial: false, firstPayment: "1 December" })) as ReactElement);
    expect(out).not.toContain("Paid in the last 30 days?");
    await pay(s.id, new Date(Date.now() - 3 * DAY));
    out = renderToStaticMarkup((await Payments({ storeId: s.id, slug: s.slug, trial: false, firstPayment: "1 December" })) as ReactElement);
    expect(out).toContain("Paid in the last 30 days?");
    expect(out).toContain(`href="/dashboard/${s.slug}/billing?step=refund"`);
  });
});
