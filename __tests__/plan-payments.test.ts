// Build plan step 2: each monthly Kgosi plan payment PayFast confirms is kept
// once, with the month it covers and its invoice and receipt numbers, for the
// owner's Plan tab (design FP-billing). Runs against the shared test DB; every
// row made here carries a random suffix and is removed in afterAll.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { chargeSucceeded, paidMonth, paidMonthEnd, planDocNumbers, planPayments } from "@/lib/billing";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const storeIds: string[] = [];
let ownerId = "";
let pfSeq = Math.floor(Math.random() * 1e9);
const pfId = () => String(9_000_000_000 + ++pfSeq);

async function makeStore(tag: string, status = "trialing") {
  const store = await prisma.store.create({
    data: {
      slug: `pp-${tag}-${SUFFIX}`,
      name: `Pp ${tag}`,
      members: { create: { userId: ownerId, role: "owner" } },
      subscription: {
        create: {
          plan: "middle",
          status,
          amountCents: 103500,
          trialEndsAt: new Date("2026-11-30T22:00:00Z"),
          cardAddedAt: new Date("2026-11-17T09:00:00Z"),
        },
      },
    },
  });
  storeIds.push(store.id);
  return store;
}

const rows = (storeId: string) => prisma.planPayment.findMany({ where: { storeId }, orderBy: { number: "asc" } });

beforeAll(async () => {
  ownerId = `pp-owner-${SUFFIX}`;
  await prisma.user.create({ data: { id: ownerId, email: `pp-owner-${SUFFIX}@example.test`, name: "Pp owner", role: "member" } });
});

afterAll(async () => {
  await prisma.planPayment.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.storeSubscription.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.storeMember.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: ownerId } });
});

describe("planDocNumbers", () => {
  it("gives the invoice and receipt the same four-digit number (KGB-0042, KGR-0042)", () => {
    expect(planDocNumbers(42)).toEqual({ invoice: "KGB-0042", receipt: "KGR-0042" });
    expect(planDocNumbers(7)).toEqual({ invoice: "KGB-0007", receipt: "KGR-0007" });
    expect(planDocNumbers(12345)).toEqual({ invoice: "KGB-12345", receipt: "KGR-12345" });
  });
});

describe("paidMonth", () => {
  it("runs from the charge's monthly anniversary of the trial end to the next, at midnight South African time", () => {
    const trialEnd = new Date("2026-11-30T22:00:00Z"); // 1 Dec, SAST
    expect(paidMonth(trialEnd, new Date("2026-12-01T04:00:00Z"))).toEqual({
      start: new Date("2026-11-30T22:00:00Z"),
      end: new Date("2026-12-31T22:00:00Z"),
    });
    // A retry a few days late still pays for the month that began on the 1st.
    expect(paidMonth(trialEnd, new Date("2027-01-04T10:00:00Z"))).toEqual({
      start: new Date("2026-12-31T22:00:00Z"),
      end: new Date("2027-01-31T22:00:00Z"),
    });
    // A month whose anniversary day is missing from the next month keeps to its last day.
    const end31 = new Date("2027-01-30T22:00:00Z"); // 31 Jan, SAST
    expect(paidMonth(end31, new Date("2027-02-28T08:00:00Z"))).toEqual({
      start: new Date("2027-02-27T22:00:00Z"),
      end: new Date("2027-03-30T22:00:00Z"),
    });
    expect(paidMonthEnd(trialEnd, new Date("2026-12-01T04:00:00Z"))).toEqual(paidMonth(trialEnd, new Date("2026-12-01T04:00:00Z")).end);
  });
});

describe("chargeSucceeded keeps each plan payment once", () => {
  it("records the plan, amount, month and PayFast's id, and numbers each payment", async () => {
    const s = await makeStore("record");
    const first = pfId();
    await chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), first);
    // PayFast telling us twice keeps one payment.
    await chargeSucceeded(s.id, new Date("2026-12-01T04:05:00Z"), first);
    await chargeSucceeded(s.id, new Date("2027-01-01T04:00:00Z"), ` ${pfId()} `);
    const saved = await rows(s.id);
    expect(saved).toHaveLength(2);
    expect(saved[0]).toMatchObject({
      plan: "middle",
      amountCents: 103500,
      periodStart: new Date("2026-11-30T22:00:00Z"),
      periodEnd: new Date("2026-12-31T22:00:00Z"),
      paidAt: new Date("2026-12-01T04:00:00Z"),
      pfPaymentId: first,
    });
    expect(saved[1].periodStart).toEqual(new Date("2026-12-31T22:00:00Z"));
    expect(saved[1].number).toBeGreaterThan(saved[0].number);

    const listed = await planPayments(s.id);
    expect(listed.map((p) => p.pfPaymentId)).toEqual([saved[1].pfPaymentId, first]);
    expect(listed[1]).toMatchObject(planDocNumbers(saved[0].number));
  });

  it("still records money PayFast took for a cancelled plan, so the owner has the receipt", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const s = await makeStore("cancelled", "cancelled");
      await chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), pfId());
      expect(await rows(s.id)).toHaveLength(1);
      expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } })).status).toBe("cancelled");
    } finally {
      err.mockRestore();
    }
  });

  it("keeps nothing without a usable PayFast id, and says so when one was expected", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const s = await makeStore("no-id");
      await chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"));
      expect(err).not.toHaveBeenCalled();
      for (const bad of ["", "abc", "12;DROP", "123456789012345678901", null]) {
        await chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), bad);
      }
      expect(err).toHaveBeenCalledTimes(5);
      expect(await rows(s.id)).toHaveLength(0);
      // The paid month still moves on, as before.
      expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } })).status).toBe("active");
    } finally {
      err.mockRestore();
    }
  });

  it("does nothing for a store with no plan", async () => {
    await expect(chargeSucceeded(`pp-none-${SUFFIX}`, new Date(), pfId())).resolves.toBeUndefined();
  });
});
