// A failed plan charge keeps the store open; it goes on hold 10 days after
// the first failed try with no payment, the first charge after the trial
// included, and a later payment opens it again (OS-plan-failed and
// EM-plan-failed, approved 18 Dec). Every row made here carries a random
// suffix and is removed in afterAll.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { StoreSubscription } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  chargeFailed,
  chargeOverdue,
  chargeSucceeded,
  failHoldDay,
  firstFailedTry,
  HOLD_CHECK_INTERVAL_MS,
  holdUnpaidPlans,
  PLAN_FAIL_HOLD_DAYS,
  startHoldChecks,
  stopHoldChecks,
  storeTakesOrders,
} from "@/lib/billing";
import { setStoreStatus } from "@/lib/crm/stores";
import { TEST_WHO } from "./support/crm-who";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const DAY = 86_400_000;
const storeIds: string[] = [];
const ownerId = `cf-owner-${SUFFIX}`;
const ago = (days: number) => new Date(Date.now() - days * DAY);

async function makeStore(tag: string, sub: Partial<Pick<StoreSubscription, "status" | "trialEndsAt" | "paidUntil" | "chargeFailedAt" | "complimentary">>) {
  const store = await prisma.store.create({
    data: {
      slug: `cf-${tag}-${SUFFIX}`,
      name: `Cf ${tag}`,
      members: { create: { userId: ownerId, role: "owner" } },
      subscription: {
        create: {
          plan: "starter",
          status: sub.status ?? "trialing",
          amountCents: 57500,
          trialEndsAt: sub.trialEndsAt ?? new Date(Date.now() + 5 * DAY),
          cardAddedAt: ago(20),
          paidUntil: sub.paidUntil ?? null,
          chargeFailedAt: sub.chargeFailedAt ?? null,
          complimentary: sub.complimentary ?? false,
        },
      },
    },
  });
  storeIds.push(store.id);
  return store;
}
const sub = (storeId: string) => prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } });
const status = async (id: string) => (await prisma.store.findUniqueOrThrow({ where: { id } })).status;

beforeAll(async () => {
  await prisma.user.create({ data: { id: ownerId, email: `cf-owner-${SUFFIX}@example.test`, name: "Cf owner", role: "member" } });
});

afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.planPayment.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.storeSubscription.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.storeMember.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: ownerId } });
});

describe("firstFailedTry and failHoldDay", () => {
  const base = { status: "active", complimentary: false, chargeFailedAt: null, trialEndsAt: ago(40), createdAt: ago(60), paidUntil: null } as const;

  it("is nothing while nothing is owed", () => {
    expect(firstFailedTry({ ...base, paidUntil: new Date(Date.now() + DAY) })).toBeNull();
    expect(firstFailedTry({ ...base, status: "trialing", trialEndsAt: new Date(Date.now() + DAY) })).toBeNull();
    expect(firstFailedTry({ ...base, complimentary: true, chargeFailedAt: ago(20) })).toBeNull();
    expect(firstFailedTry({ ...base, status: "cancelled", chargeFailedAt: ago(20) })).toBeNull();
    expect(failHoldDay({ ...base })).toBeNull();
  });

  it("uses PayFast's failed try, or the charge date when no notice came", () => {
    const failed = ago(2);
    expect(firstFailedTry({ ...base, chargeFailedAt: failed })).toEqual(failed);
    expect(failHoldDay({ ...base, chargeFailedAt: failed })).toEqual(new Date(failed.getTime() + PLAN_FAIL_HOLD_DAYS * DAY));
    const due = ago(3);
    expect(firstFailedTry({ ...base, paidUntil: due })).toEqual(due);
    expect(firstFailedTry({ ...base, status: "trialing", trialEndsAt: due })).toEqual(due);
  });

  it("is overdue only from the 10th day", () => {
    expect(chargeOverdue({ ...base, chargeFailedAt: ago(9) })).toBe(false);
    expect(chargeOverdue({ ...base, chargeFailedAt: ago(10) })).toBe(true);
  });
});

describe("storeTakesOrders after a failed charge", () => {
  it("keeps an active plan open for 10 days after the first failed try, then stops", async () => {
    const open = { status: "open" };
    const s = await makeStore("active-open", { status: "active", paidUntil: ago(4), chargeFailedAt: ago(4) });
    expect(storeTakesOrders(open, await sub(s.id))).toBe(true);
    const late = await makeStore("active-late", { status: "active", paidUntil: ago(11), chargeFailedAt: ago(11) });
    expect(storeTakesOrders(open, await sub(late.id))).toBe(false);
  });
});

describe("chargeFailed, holdUnpaidPlans and a later payment", () => {
  it("records only the first failed try and keeps the store open", async () => {
    const s = await makeStore("first", { status: "trialing", trialEndsAt: ago(1) });
    expect(await chargeFailed(s.id, ago(1))).toBe(true);
    const first = (await sub(s.id)).chargeFailedAt;
    // PayFast's retry: not a first try, so no second EM-plan-failed.
    expect(await chargeFailed(s.id)).toBe(false);
    expect((await sub(s.id)).chargeFailedAt).toEqual(first);
    expect(await holdUnpaidPlans(s.id)).toBe(0);
    expect(await status(s.id)).toBe("open");
  });

  it("holds a trial's unpaid first charge after 10 days, once, and a payment opens it again", async () => {
    const s = await makeStore("trial-held", { status: "trialing", trialEndsAt: ago(11), chargeFailedAt: ago(11) });
    expect(await holdUnpaidPlans([s.id])).toBe(1);
    expect(await status(s.id)).toBe("on_hold");
    expect((await sub(s.id)).failHeldAt).toBeInstanceOf(Date);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: s.id } })).holdReason).toBe("plan_unpaid");

    await chargeSucceeded(s.id);
    const after = await sub(s.id);
    expect(after).toMatchObject({ status: "active", chargeFailedAt: null, failHeldAt: null });
    expect(await status(s.id)).toBe("open");
  });

  it("holds an active plan's unpaid charge with no notice 10 days after the paid month ended", async () => {
    const s = await makeStore("active-held", { status: "active", trialEndsAt: ago(50), paidUntil: ago(12) });
    expect(await holdUnpaidPlans(s.id)).toBe(1);
    expect(await status(s.id)).toBe("on_hold");
  });

  it("leaves complimentary stores alone", async () => {
    const s = await makeStore("comp", { status: "trialing", trialEndsAt: ago(30), complimentary: true });
    expect(await holdUnpaidPlans(s.id)).toBe(0);
    expect(await status(s.id)).toBe("open");
  });

  it("a payment with no hold just clears the failed try", async () => {
    const s = await makeStore("clear", { status: "active", trialEndsAt: ago(30), paidUntil: ago(1), chargeFailedAt: ago(1) });
    await chargeSucceeded(s.id);
    expect((await sub(s.id)).chargeFailedAt).toBeNull();
    expect(await status(s.id)).toBe("open");
  });
});

describe("an admin reopen, an admin hold and the hold interval", () => {
  it("a store a Kgosi admin reopened after the hold takes orders again for that charge", async () => {
    const s = await makeStore("reopen", { status: "trialing", trialEndsAt: ago(11), chargeFailedAt: ago(11) });
    expect(await holdUnpaidPlans(s.id)).toBe(1);
    expect(storeTakesOrders({ status: await status(s.id) }, await sub(s.id))).toBe(false);
    expect(await setStoreStatus(s.id, "open", TEST_WHO)).toEqual({ ok: true });
    expect(await holdUnpaidPlans(s.id)).toBe(0);
    expect(storeTakesOrders({ status: await status(s.id) }, await sub(s.id))).toBe(true);
  });

  it("a payment doesn't reopen a store a Kgosi admin put on hold after reopening it", async () => {
    const s = await makeStore("admin-hold", { status: "trialing", trialEndsAt: ago(11), chargeFailedAt: ago(11) });
    await holdUnpaidPlans(s.id);
    await setStoreStatus(s.id, "open", TEST_WHO);
    await setStoreStatus(s.id, "on_hold", TEST_WHO);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: s.id } })).holdReason).toBe("kgosi");
    await chargeSucceeded(s.id);
    expect(await status(s.id)).toBe("on_hold");
    expect(await sub(s.id)).toMatchObject({ status: "active", chargeFailedAt: null });
  });

  it("holds and records the hold in one transaction: a failed write leaves the store open", async () => {
    const s = await makeStore("tx", { status: "trialing", trialEndsAt: ago(11), chargeFailedAt: ago(11) });
    const spy = vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(new Error("db down"));
    await expect(holdUnpaidPlans(s.id)).rejects.toThrow("db down");
    spy.mockRestore();
    expect(await status(s.id)).toBe("open");
  });

  it("runs the hold check on its own interval, never in tests, and logs a failed pass", async () => {
    expect(startHoldChecks({ APP_ENV: "test" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(startHoldChecks({ NODE_ENV: "test" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(startHoldChecks({ VITEST: "true" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    vi.useFakeTimers();
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const find = vi.spyOn(prisma.storeSubscription, "findMany").mockRejectedValue(new Error("db down"));
    try {
      expect(startHoldChecks({ NODE_ENV: "production" } as unknown as NodeJS.ProcessEnv)).toBe(true);
      expect(startHoldChecks({ NODE_ENV: "production" } as unknown as NodeJS.ProcessEnv)).toBe(false);
      await vi.advanceTimersByTimeAsync(HOLD_CHECK_INTERVAL_MS);
      expect(find.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(err).toHaveBeenCalledWith("billing: unpaid-plan hold skipped:", "Error");
    } finally {
      stopHoldChecks();
      stopHoldChecks();
      find.mockRestore();
      err.mockRestore();
      vi.useRealTimers();
    }
  });
});
