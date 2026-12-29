// A cancelled plan keeps its store open until the end of what the owner
// already has (free trial or paid month), then the store goes on hold and is
// never deleted. Decided 13 Dec 2026. Runs against the shared test DB; every
// row made here carries a random suffix and is removed in afterAll.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import {
  addMonths,
  cancelPlan,
  chargeSucceeded,
  holdEndedPlans,
  openUntil,
  paidMonthEnd,
  planEnded,
  storeTakesOrders,
} from "@/lib/billing";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const DAY = 86_400_000;
const storeIds: string[] = [];
let ownerId = "";

async function makeStore(
  tag: string,
  sub: Partial<{
    status: string;
    trialEndsAt: Date | null;
    cardAddedAt: Date | null;
    paidUntil: Date | null;
    complimentary: boolean;
  }>,
  storeStatus = "open",
) {
  const store = await prisma.store.create({
    data: {
      slug: `pm-${tag}-${SUFFIX}`,
      name: `Pm ${tag}`,
      status: storeStatus,
      members: { create: { userId: ownerId, role: "owner" } },
      subscription: {
        create: {
          plan: "starter",
          status: sub.status ?? "trialing",
          amountCents: 57500,
          trialEndsAt: sub.trialEndsAt === undefined ? new Date(Date.now() + 14 * DAY) : sub.trialEndsAt,
          cardAddedAt: sub.cardAddedAt ?? null,
          paidUntil: sub.paidUntil ?? null,
          complimentary: sub.complimentary ?? false,
        },
      },
    },
  });
  storeIds.push(store.id);
  return store;
}

const row = (storeId: string) => prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } });
const storeRow = (id: string) => prisma.store.findUniqueOrThrow({ where: { id } });

beforeAll(async () => {
  ownerId = `pm-owner-${SUFFIX}`;
  await prisma.user.create({ data: { id: ownerId, email: `pm-owner-${SUFFIX}@example.test`, name: "Pm owner", role: "member" } });
});

afterAll(async () => {
  const ids = storeIds;
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: ids } } });
  await prisma.storeSubscription.deleteMany({ where: { storeId: { in: ids } } });
  await prisma.storeMember.deleteMany({ where: { storeId: { in: ids } } });
  await prisma.store.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: ownerId } });
});

describe("addMonths", () => {
  it("moves by calendar months and keeps the time of day", () => {
    expect(addMonths(new Date("2026-01-15T22:00:00Z"), 1).toISOString()).toBe("2026-02-15T22:00:00.000Z");
    expect(addMonths(new Date("2026-11-30T10:00:00Z"), 2).toISOString()).toBe("2027-01-30T10:00:00.000Z");
    expect(addMonths(new Date("2026-03-10T00:00:00Z"), 0).toISOString()).toBe("2026-03-10T00:00:00.000Z");
  });

  it("uses the last day of a shorter month", () => {
    expect(addMonths(new Date("2026-01-31T08:00:00Z"), 1).toISOString()).toBe("2026-02-28T08:00:00.000Z");
    expect(addMonths(new Date("2028-01-31T08:00:00Z"), 1).toISOString()).toBe("2028-02-29T08:00:00.000Z");
    expect(addMonths(new Date("2026-05-31T08:00:00Z"), -1).toISOString()).toBe("2026-04-30T08:00:00.000Z");
  });
});

describe("paidMonthEnd", () => {
  const trialEnd = new Date("2026-01-10T22:00:00Z");

  it("pays for the month that starts on the charge day", () => {
    expect(paidMonthEnd(trialEnd, trialEnd).toISOString()).toBe("2026-02-10T22:00:00.000Z");
    expect(paidMonthEnd(trialEnd, new Date("2026-03-10T22:00:00Z")).toISOString()).toBe("2026-04-10T22:00:00.000Z");
  });

  it("counts a retried charge a few days late in the same month", () => {
    expect(paidMonthEnd(trialEnd, new Date("2026-03-13T09:00:00Z")).toISOString()).toBe("2026-04-10T22:00:00.000Z");
    // Just before the next charge day still belongs to the month before.
    expect(paidMonthEnd(trialEnd, new Date("2026-04-10T21:59:00Z")).toISOString()).toBe("2026-04-10T22:00:00.000Z");
  });

  it("treats a charge before the trial ends as the first month", () => {
    expect(paidMonthEnd(trialEnd, new Date("2026-01-08T00:00:00Z")).toISOString()).toBe("2026-02-10T22:00:00.000Z");
  });

  it("counts a charge on the charge date as that month, whatever the time of day", () => {
    // The trial ended at 14:37 South African time; PayFast charged at 02:00 on
    // the same date a month later. That charge pays for the month that starts
    // that day, so the plan runs to midnight on the next charge date.
    const midday = new Date("2027-01-27T12:37:00Z");
    expect(paidMonthEnd(midday, new Date("2027-02-27T00:00:00Z")).toISOString()).toBe("2027-03-26T22:00:00.000Z");
    expect(paidMonthEnd(midday, midday).toISOString()).toBe("2027-02-26T22:00:00.000Z");
    // Late on the day before the charge date still belongs to the month before.
    expect(paidMonthEnd(midday, new Date("2027-02-26T21:59:00Z")).toISOString()).toBe("2027-02-26T22:00:00.000Z");
  });

  it("follows a trial ending on 29 February", () => {
    const leap = new Date("2028-02-28T22:00:00Z"); // 29 Feb 2028 in South Africa
    expect(paidMonthEnd(leap, new Date("2028-03-28T22:00:00Z")).toISOString()).toBe("2028-04-28T22:00:00.000Z");
    expect(paidMonthEnd(leap, new Date("2029-02-27T22:00:00Z")).toISOString()).toBe("2029-03-28T22:00:00.000Z");
  });

  it("follows a trial ending on the 31st through short months", () => {
    const end31 = new Date("2026-01-31T22:00:00Z");
    expect(paidMonthEnd(end31, new Date("2026-02-28T23:00:00Z")).toISOString()).toBe("2026-03-31T22:00:00.000Z");
    expect(paidMonthEnd(end31, new Date("2026-02-27T23:00:00Z")).toISOString()).toBe("2026-02-28T22:00:00.000Z");
  });
});

describe("openUntil, storeTakesOrders and planEnded with a paid month", () => {
  const now = new Date("2026-06-01T10:00:00Z");
  const base = {
    id: "x",
    storeId: "x",
    plan: "starter",
    status: "cancelled",
    amountCents: 57500,
    trialEndsAt: new Date("2026-04-01T10:00:00Z"),
    cardAddedAt: new Date("2026-03-18T10:00:00Z"),
    payfastToken: null,
    cancelledAt: now,
    cancelledBy: "u",
    paidUntil: new Date("2026-06-20T10:00:00Z") as Date | null,
    planEndHeldAt: null as Date | null,
    nextPlan: null,
    nextPlanFrom: null,
    planChangedAt: null,
    previousPlan: null,
    previousAmountCents: null,
    previousPlanUntil: null,
    chargeFailedAt: null as Date | null,
    payfastCancelPendingAt: null as Date | null,
    cancelReason: null as string | null,
    cancelNote: null as string | null,
    failHeldAt: null as Date | null,
    complimentary: false,
    createdAt: new Date("2026-03-18T10:00:00Z"),
    updatedAt: now,
  };
  const open = { status: "open" };

  it("keeps a cancelled paid plan open to the end of its paid month", () => {
    expect(openUntil(base, now)).toEqual(base.paidUntil);
    expect(storeTakesOrders(open, base, now)).toBe(true);
    expect(planEnded(base, now)).toBe(false);
  });

  it("ends once the paid month is over", () => {
    const later = new Date("2026-06-20T10:00:01Z");
    expect(openUntil(base, later)).toBeNull();
    expect(storeTakesOrders(open, base, later)).toBe(false);
    expect(planEnded(base, later)).toBe(true);
  });

  it("uses the trial end when it is later than the paid month", () => {
    const trialLater = { ...base, trialEndsAt: new Date("2026-07-01T10:00:00Z") };
    expect(openUntil(trialLater, now)).toEqual(trialLater.trialEndsAt);
    expect(openUntil({ ...base, paidUntil: null, trialEndsAt: trialLater.trialEndsAt }, now)).toEqual(trialLater.trialEndsAt);
  });

  it("never opens a plan that had no card, whatever it says it paid", () => {
    const noCard = { ...base, cardAddedAt: null };
    expect(openUntil(noCard, now)).toBeNull();
    expect(storeTakesOrders(open, noCard, now)).toBe(false);
    expect(planEnded(noCard, now)).toBe(true);
  });

  it("only calls a cancelled, paying plan ended", () => {
    const later = new Date("2026-07-01T00:00:00Z");
    expect(planEnded(null, later)).toBe(false);
    expect(planEnded({ ...base, status: "active" }, later)).toBe(false);
    expect(planEnded({ ...base, complimentary: true }, later)).toBe(false);
  });
});

describe("chargeSucceeded records the paid month", () => {
  it("sets paidUntil from the trial end and moves it forward each month", async () => {
    const trialEnd = new Date("2026-02-05T22:00:00Z");
    const s = await makeStore("charge", { status: "trialing", trialEndsAt: trialEnd, cardAddedAt: new Date("2026-01-22T10:00:00Z") });
    await chargeSucceeded(s.id, new Date("2026-02-05T22:05:00Z"));
    expect(await row(s.id)).toMatchObject({ status: "active", paidUntil: new Date("2026-03-05T22:00:00Z") });
    await chargeSucceeded(s.id, new Date("2026-03-06T08:00:00Z"));
    expect((await row(s.id)).paidUntil).toEqual(new Date("2026-04-05T22:00:00Z"));
    // A late or repeated notice for an earlier month never moves it back.
    await chargeSucceeded(s.id, new Date("2026-02-06T08:00:00Z"));
    expect((await row(s.id)).paidUntil).toEqual(new Date("2026-04-05T22:00:00Z"));
  });

  it("leaves a cancelled plan's paid month alone", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const paid = new Date(Date.now() + 5 * DAY);
      const s = await makeStore("charge-gone", { status: "cancelled", cardAddedAt: new Date(), paidUntil: paid });
      await chargeSucceeded(s.id, new Date(Date.now() + 40 * DAY));
      expect(await row(s.id)).toMatchObject({ status: "cancelled", paidUntil: paid });
    } finally {
      err.mockRestore();
    }
  });

  it("does nothing for a store with no plan", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(chargeSucceeded(`pm-none-${SUFFIX}`)).resolves.toBeUndefined();
    } finally {
      err.mockRestore();
    }
  });
});

describe("cancelling a paid plan", () => {
  it("keeps the store taking orders until the paid month ends", async () => {
    const paid = new Date(Date.now() + 10 * DAY);
    const s = await makeStore("cancel-paid", {
      status: "active",
      trialEndsAt: new Date(Date.now() - 20 * DAY),
      cardAddedAt: new Date(Date.now() - 34 * DAY),
      paidUntil: paid,
    });
    expect(await cancelPlan(s.id, ownerId)).toEqual({ ok: true, payfastCancelled: null });
    const sub = await row(s.id);
    expect(sub.status).toBe("cancelled");
    expect(openUntil(sub)).toEqual(paid);
    expect(storeTakesOrders(await storeRow(s.id), sub)).toBe(true);
    expect(await holdEndedPlans(s.id)).toBe(0);
    expect((await storeRow(s.id)).status).toBe("open");
    // Once the month is over it goes on hold, and is still there.
    expect(await holdEndedPlans(s.id, new Date(paid.getTime() + 1000))).toBe(1);
    expect((await storeRow(s.id)).status).toBe("on_hold");
  });
});

describe("holdEndedPlans", () => {
  it("puts only ended, cancelled, open stores on hold", async () => {
    const past = new Date(Date.now() - 2 * DAY);
    const ended = await makeStore("ended", { status: "cancelled", cardAddedAt: new Date(Date.now() - 40 * DAY), trialEndsAt: past, paidUntil: past });
    const noCard = await makeStore("nocard", { status: "cancelled" });
    const running = await makeStore("running", { status: "cancelled", cardAddedAt: new Date(), paidUntil: new Date(Date.now() + 3 * DAY) });
    const live = await makeStore("live", { status: "active", cardAddedAt: new Date(), trialEndsAt: past, paidUntil: past });
    const comp = await makeStore("comp", { status: "cancelled", complimentary: true, trialEndsAt: past });
    const held = await makeStore("held", { status: "cancelled", trialEndsAt: past }, "on_hold");

    expect(await holdEndedPlans([ended.id, noCard.id, running.id, live.id, comp.id, held.id])).toBe(2);
    expect((await storeRow(ended.id)).status).toBe("on_hold");
    expect((await storeRow(noCard.id)).status).toBe("on_hold");
    expect((await storeRow(running.id)).status).toBe("open");
    expect((await storeRow(live.id)).status).toBe("open");
    expect((await storeRow(comp.id)).status).toBe("open");
    expect((await storeRow(held.id)).status).toBe("on_hold");
    // Nothing deleted, and a second run changes nothing.
    expect(await prisma.store.count({ where: { id: { in: [ended.id, noCard.id] } } })).toBe(2);
    expect(await holdEndedPlans(ended.id)).toBe(0);
  });

  it("checks just the store it is given", async () => {
    const past = new Date(Date.now() - DAY);
    const a = await makeStore("one-a", { status: "cancelled", trialEndsAt: past });
    const b = await makeStore("one-b", { status: "cancelled", trialEndsAt: past });
    expect(await holdEndedPlans(a.id)).toBe(1);
    expect((await storeRow(a.id)).status).toBe("on_hold");
    expect((await storeRow(b.id)).status).toBe("open");
  });

  it("leaves a store open once a Kgosi admin reopens it", async () => {
    const past = new Date(Date.now() - DAY);
    const s = await makeStore("reopened", { status: "cancelled", cardAddedAt: new Date(Date.now() - 40 * DAY), trialEndsAt: past, paidUntil: past });
    await prisma.storeSubscription.update({ where: { storeId: s.id }, data: { cancelledAt: new Date(Date.now() - 2 * DAY) } });
    expect(await holdEndedPlans(s.id)).toBe(1);
    expect((await row(s.id)).planEndHeldAt).toBeInstanceOf(Date);
    await prisma.store.update({ where: { id: s.id }, data: { status: "open" } });
    expect(await holdEndedPlans(s.id)).toBe(0);
    expect((await storeRow(s.id)).status).toBe("open");
  });

  it("holds the store again after a later cancel", async () => {
    const past = new Date(Date.now() - DAY);
    const s = await makeStore("recancel", { status: "cancelled", cardAddedAt: new Date(Date.now() - 40 * DAY), trialEndsAt: past, paidUntil: past });
    await prisma.storeSubscription.update({
      where: { storeId: s.id },
      data: { planEndHeldAt: new Date(Date.now() - 10 * DAY), cancelledAt: new Date(Date.now() - DAY) },
    });
    expect(await holdEndedPlans([s.id])).toBe(1);
    expect((await storeRow(s.id)).status).toBe("on_hold");
  });
});
