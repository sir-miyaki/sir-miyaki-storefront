// The owner's plan change (FG-plan, FG-pick, FG-confirm, FG-done and
// EM-plan-changed, approved 28 Dec 2026): every line checked word for word
// against the drawings, and PayFast's subscription update call.
import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import {
  canChangePlan,
  confirmText,
  doneText,
  fgPlanCard,
  firstPick,
  nextPaymentDay,
  pickAllowed,
  pickOptions,
  planChangedEmail,
  planInForce,
  sastDayMonth,
  type ChangeSub,
} from "@/lib/plan-change-words";
import { pfEncode, updateSubscriptionAmount, type MerchantCreds } from "@/lib/payfast";
import { renderEmail } from "@/lib/email/frame";
import { fakeKey } from "./support/fake-keys";

// The drawings' store: Middle, free trial until 30 December, first charge 31 December.
const TRIAL: ChangeSub = {
  plan: "middle",
  status: "trialing",
  amountCents: 103500,
  trialEndsAt: new Date("2026-12-30T22:00:00Z"),
  createdAt: new Date("2026-12-16T22:00:00Z"),
  paidUntil: null,
  cardAddedAt: new Date("2026-12-16T22:00:00Z"),
  complimentary: false,
  payfastToken: "test-token-0000-0000-000000000009",
  nextPlan: null,
  nextPlanFrom: null,
};
const ACTIVE: ChangeSub = { ...TRIAL, status: "active", paidUntil: new Date("2027-01-29T22:00:00Z") };

describe("FG-plan", () => {
  it("reads as the drawing for a free trial", () => {
    expect(fgPlanCard(TRIAL, 0)).toEqual({
      heading: "Middle plan",
      waiting: null,
      line: "Free trial until 30 December. Then R1,035 a month, charged on PayFast.",
      rows: [
        { label: "Next charge", value: "R1,035 on 31 December" },
        { label: "Card", value: "Kept by PayFast" },
        { label: "Extra staff", value: "None · R69 a month each" },
      ],
      receipts: "No charges yet. Your first receipt arrives by email on 31 December.",
    });
  });

  it("a paid plan has no trial words and no Receipts card; staff are counted", () => {
    const c = fgPlanCard(ACTIVE, 2);
    expect(c.line).toBe("R1,035 a month, charged on PayFast.");
    expect(c.rows[0].value).toBe("R1,035 on 30 January");
    expect(c.rows[2].value).toBe("2 · R69 a month each");
    expect(c.receipts).toBeNull();
  });

  it("FG-plan-waiting: a waiting move reads as the drawing", () => {
    const c = fgPlanCard({ ...TRIAL, nextPlan: "starter", nextPlanFrom: TRIAL.trialEndsAt }, 0);
    expect(c.waiting).toEqual({
      title: "Moving to Starter on 31 December",
      text: "Starter is R575 a month. Until then you keep everything in Middle.",
      keep: "Keep Middle instead",
    });
    expect(c.line).toBe("Free trial until 30 December. Then R1,035 a month, charged on PayFast.");
    expect(c.rows[0].value).toBe("R575 on 31 December, for Starter");
    // No day saved: the next payment's day.
    expect(fgPlanCard({ ...TRIAL, nextPlan: "starter" }, 0).waiting?.title).toBe("Moving to Starter on 31 December");
    expect(fgPlanCard({ ...TRIAL, nextPlan: "nonsense" }, 0).waiting).toBeNull();
  });

  it("dates are South African days", () => {
    expect(sastDayMonth(new Date("2026-12-30T22:00:00Z"))).toBe("31 December");
    expect(nextPaymentDay({ ...TRIAL, trialEndsAt: null })).toEqual(new Date("2026-12-30T22:00:00Z"));
    expect(nextPaymentDay({ ...ACTIVE, paidUntil: null })).toEqual(TRIAL.trialEndsAt);
  });
});

describe("who can change", () => {
  it("a trial with its card, or a paid plan, with a PayFast subscription", () => {
    expect(canChangePlan(TRIAL)).toBe(true);
    expect(canChangePlan(ACTIVE)).toBe(true);
    expect(canChangePlan(null)).toBe(false);
    expect(canChangePlan({ ...TRIAL, cardAddedAt: null })).toBe(false);
    expect(canChangePlan({ ...TRIAL, payfastToken: null })).toBe(false);
    expect(canChangePlan({ ...TRIAL, complimentary: true })).toBe(false);
    expect(canChangePlan({ ...TRIAL, status: "cancelled" })).toBe(false);
    expect(canChangePlan({ ...TRIAL, status: "pending_card" })).toBe(false);
  });
});

describe("FG-pick", () => {
  it("lists the plans as drawn, Starter ticked", () => {
    expect(pickOptions(TRIAL)).toEqual([
      { id: "starter", name: "Starter", price: "R575 a month", note: "Fewer products and no extra staff.", open: true, current: false },
      { id: "middle", name: "Middle", price: "R1,035 a month", note: "Your plan now.", open: true, current: true },
      { id: "pro", name: "Pro", price: "R1,725 a month", note: "Coming soon.", open: false, current: false },
    ]);
    expect(firstPick(TRIAL)).toBe("starter");
    expect(firstPick({ plan: "starter" })).toBe("middle");
    expect(pickOptions({ plan: "starter" })[1].note).toBeNull();
  });

  it("only an open plan that isn't the store's own or already waiting", () => {
    expect(pickAllowed(TRIAL, "starter")).toBe(true);
    expect(pickAllowed(TRIAL, "middle")).toBe(false);
    expect(pickAllowed(TRIAL, "pro")).toBe(false);
    expect(pickAllowed(TRIAL, "yearly")).toBe(false);
    expect(pickAllowed(TRIAL, 7)).toBe(false);
    expect(pickAllowed({ plan: "middle", nextPlan: "starter" }, "starter")).toBe(false);
  });
});

describe("FG-confirm", () => {
  it("moving down: the drawing's words", () => {
    expect(confirmText(TRIAL, "starter")).toEqual({
      title: "Move to Starter?",
      body: "Starter is R575 a month, from 31 December when your trial ends. Your store, products and orders stay as they are.",
      lose: { heading: "You'll lose 1 thing", text: "Starter has a smaller product limit than Middle. Products over the limit are hidden, not deleted." },
      move: "Move to Starter",
      keep: "Keep Middle",
      error: { heading: "PayFast didn’t accept the change", text: "You’re still on Middle. Try again in a few minutes." },
    });
  });
  it("moving up loses nothing; a paid plan has no trial words", () => {
    const up = confirmText({ ...ACTIVE, plan: "starter", amountCents: 57500 }, "middle");
    expect(up.lose).toBeNull();
    expect(up.body).toBe("Middle is R1,035 a month, from 30 January. Your store, products and orders stay as they are.");
    expect(up.keep).toBe("Keep Starter");
  });
});

describe("FG-done", () => {
  it("reads as the drawing", () => {
    expect(doneText({ ...TRIAL, nextPlan: "starter", nextPlanFrom: TRIAL.trialEndsAt })).toEqual({
      banner: "You're on Starter from 31 December",
      note: "We emailed you a note of the change.",
      heading: "Starter plan",
      line: "Free trial until 30 December. Then R575 a month, charged on PayFast.",
    });
    expect(doneText({ ...ACTIVE, nextPlan: "starter" }).line).toBe("R575 a month, charged on PayFast.");
    expect(doneText({ ...ACTIVE, nextPlan: "starter" }).banner).toBe("You're on Starter from 30 January");
  });
});

describe("limits follow the new plan from its first day", () => {
  it("planInForce", () => {
    const sub = { plan: "middle", nextPlan: "starter", nextPlanFrom: new Date("2026-12-30T22:00:00Z") };
    expect(planInForce(sub, new Date("2026-12-30T21:59:59Z")).productLimit).toBe(500);
    expect(planInForce(sub, new Date("2026-12-30T22:00:00Z")).productLimit).toBe(150);
    expect(planInForce({ plan: "middle" }).id).toBe("middle");
    expect(planInForce({ plan: "middle", nextPlan: "bogus", nextPlanFrom: new Date(0) }).id).toBe("middle");
    expect(planInForce(null).id).toBe("starter");
  });

  it("planInForce: a move up never takes effect by date, only through chargeSucceeded", () => {
    const up = { plan: "starter", nextPlan: "middle", nextPlanFrom: new Date("2026-12-30T22:00:00Z") };
    expect(planInForce(up, new Date("2026-12-30T21:59:59Z")).id).toBe("starter");
    expect(planInForce(up, new Date("2027-01-15T00:00:00Z")).id).toBe("starter");
    expect(planInForce(up, new Date("2027-01-15T00:00:00Z")).productLimit).toBe(150);
  });
});

describe("EM-plan-changed", () => {
  const w = planChangedEmail({
    storeName: "Kgosi demo: Streetwear",
    ownerName: "Amahle",
    from: "middle",
    to: "starter",
    changedAt: new Date("2027-01-12T08:00:00Z"),
    startsOn: new Date("2027-01-29T22:00:00Z"),
  });
  it("the drawing's words", () => {
    expect(w).toEqual({
      subject: "Your Kgosi plan changes to Starter on 30 January",
      kicker: "Kgosi · Plan changed",
      heading: "You’re on Starter from 30 January.",
      paragraph: "You changed Kgosi demo: Streetwear from the Middle plan to Starter on 12 January. You keep Middle until then.",
      rows: [
        { label: "Until 29 January: Middle", value: "R1,035 a month" },
        { label: "From 30 January: Starter", value: "R575 a month" },
      ],
      button: "See your plan",
      footer: "You keep 100% of your sales. Kgosi only charges for your plan. You're getting this because you have a store on Kgosi.",
    });
  });
  it("the rows part draws the drawing's table and its text copy", () => {
    const email = renderEmail({
      subject: w.subject,
      brand: { kind: "kgosi" },
      kicker: w.kicker,
      heading: w.heading,
      parts: [{ type: "rows", rows: [{ label: "A <b>", value: "R1" }] }],
      footer: w.footer,
      siteUrl: "https://kgosi.shop",
    });
    expect(email.html).toContain("A &lt;b&gt;");
    expect(email.html).toContain("padding:10px 0;border-bottom:1px solid #DDD2BE;color:#1E2A24");
    expect(email.html).toContain("font:500 13px 'JetBrains Mono'");
    expect(email.text).toContain("A <b>: R1");
  });
});

describe("PayFast: update subscription amount", () => {
  const creds: MerchantCreds = { merchantId: "10000100", merchantKey: fakeKey("sk", "test", "pfkey"), passphrase: fakeKey("sk", "test", "pfpass"), mode: "sandbox" };
  const token = "test-token-0000-0000-000000000009";

  it("PATCHes the update call on the sandbox, the amount in cents in the body and the signature", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetcher = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return { ok: true, text: async () => "{}" };
    });
    expect(await updateSubscriptionAmount(creds, token, 57500, fetcher)).toBe(true);
    expect(calls[0].url).toBe(`https://api.payfast.co.za/subscriptions/${token}/update?testing=true`);
    expect(calls[0].init.method).toBe("PATCH");
    expect(calls[0].init.body).toBe("amount=57500");
    const h = calls[0].init.headers as Record<string, string>;
    const values: Record<string, string> = { amount: "57500", "merchant-id": "10000100", timestamp: h.timestamp, version: "v1", passphrase: creds.passphrase! };
    const base = Object.keys(values)
      .sort()
      .map((k) => `${k}=${pfEncode(values[k])}`)
      .join("&");
    expect(h.signature).toBe(createHash("md5").update(base).digest("hex"));
  });

  it("live has no testing flag; bad input, a refusal or a network failure is false", async () => {
    const ok = vi.fn(async () => ({ ok: true, text: async () => "" }));
    expect(await updateSubscriptionAmount({ ...creds, mode: "live" }, token, 57500, ok)).toBe(true);
    expect((ok.mock.calls[0] as unknown[])[0]).toBe(`https://api.payfast.co.za/subscriptions/${token}/update`);
    expect(await updateSubscriptionAmount(creds, "bad token!", 57500, ok)).toBe(false);
    expect(await updateSubscriptionAmount(creds, token, 0, ok)).toBe(false);
    expect(await updateSubscriptionAmount(creds, token, 1.5, ok)).toBe(false);
    expect(await updateSubscriptionAmount(creds, token, 57500, vi.fn(async () => ({ ok: false, text: async () => "" })))).toBe(false);
    expect(
      await updateSubscriptionAmount(
        creds,
        token,
        57500,
        vi.fn(async () => {
          throw new Error("down");
        }),
      ),
    ).toBe(false);
  });
});
