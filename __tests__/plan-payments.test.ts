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
const charge = (pfPaymentId: string | null, plan = "middle", amountCents = 103500) => ({ pfPaymentId, plan, amountCents });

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
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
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
    await chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), charge(first));
    // PayFast telling us twice keeps one payment and uses no second number.
    await chargeSucceeded(s.id, new Date("2026-12-01T04:05:00Z"), charge(first));
    await chargeSucceeded(s.id, new Date("2027-01-01T04:00:00Z"), charge(` ${pfId()} `));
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
    expect(saved[0].refundDue).toBe(false);
    expect(saved[1].number).toBe(saved[0].number + 1);

    const listed = await planPayments(s.id);
    expect(listed.map((p) => p.number)).toEqual([saved[1].number, saved[0].number]);
    expect(listed[1]).toMatchObject(planDocNumbers(saved[0].number));
    // Only what the Plan tab shows leaves the database.
    expect(Object.keys(listed[0]).sort()).toEqual(
      ["amountCents", "invoice", "number", "paidAt", "periodEnd", "periodStart", "plan", "receipt", "refundDue"],
    );
  });

  it("still records money PayFast took for a cancelled plan, so the owner has the receipt", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const s = await makeStore("cancelled", "cancelled");
      await chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), charge(pfId()));
      const kept = await rows(s.id);
      expect(kept).toHaveLength(1);
      expect(kept[0].refundDue).toBe(true);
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
        await chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), charge(bad));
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
    await expect(chargeSucceeded(`pp-none-${SUFFIX}`, new Date(), charge(pfId()))).resolves.toBeUndefined();
  });

  it("records the plan and amount PayFast's notice was checked against, not a later change", async () => {
    const s = await makeStore("verified");
    await prisma.storeSubscription.update({ where: { storeId: s.id }, data: { plan: "pro", amountCents: 172500 } });
    await chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), charge(pfId(), "middle", 103500));
    expect((await rows(s.id))[0]).toMatchObject({ plan: "middle", amountCents: 103500 });
  });

  it("keeps one row when two notices for the same payment arrive together", async () => {
    const s = await makeStore("race");
    const id = pfId();
    await Promise.all([
      chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), charge(id)),
      chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), charge(id)),
      chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), charge(id)),
    ]);
    expect(await rows(s.id)).toHaveLength(1);
  });

  it("says so when PayFast's payment id is already kept for another store", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const a = await makeStore("taken-a");
      const b = await makeStore("taken-b");
      const id = pfId();
      await chargeSucceeded(a.id, new Date("2026-12-01T04:00:00Z"), charge(id));
      await chargeSucceeded(b.id, new Date("2026-12-01T04:00:00Z"), charge(id));
      expect(await rows(b.id)).toHaveLength(0);
      expect(err).toHaveBeenCalledWith(expect.stringContaining("already kept for another store"));
    } finally {
      err.mockRestore();
    }
  });

  it("passes on any database failure other than a repeated payment", async () => {
    const s = await makeStore("db-fail");
    const spy = vi.spyOn(prisma.planPayment, "create").mockRejectedValueOnce(Object.assign(new Error("boom"), { code: "P1001" }));
    try {
      await expect(chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), charge(pfId()))).rejects.toThrow("boom");
    } finally {
      spy.mockRestore();
    }
  });

  it("starts the month at midnight South African time, even for a charge late in the UTC day", async () => {
    const s = await makeStore("boundary");
    // 23:30 UTC on 30 Nov is 01:30 on 1 Dec in South Africa.
    await chargeSucceeded(s.id, new Date("2026-11-30T23:30:00Z"), charge(pfId()));
    expect((await rows(s.id))[0]).toMatchObject({
      periodStart: new Date("2026-11-30T22:00:00Z"),
      periodEnd: new Date("2026-12-31T22:00:00Z"),
    });
  });
});
