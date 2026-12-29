/**
 * Fixes from the review of the Kgosi platform change: a trial with no first
 * charge stops taking orders, and sign-in trusts the www address too.
 */
import { describe, expect, it } from "vitest";
import type { StoreSubscription } from "@prisma/client";
import { PLAN_FAIL_HOLD_DAYS, storeTakesOrders, TRIAL_GRACE_DAYS } from "@/lib/billing";
import { trustedOrigins } from "@/lib/secret";

const DAY = 86_400_000;
const now = new Date("2026-12-20T10:00:00Z");

function sub(over: Partial<StoreSubscription>): StoreSubscription {
  return {
    status: "trialing",
    complimentary: false,
    trialEndsAt: new Date(now.getTime() + DAY),
    createdAt: new Date(now.getTime() - 13 * DAY),
    ...over,
  } as StoreSubscription;
}
const open = { status: "open" } as const;

describe("storeTakesOrders", () => {
  it("takes orders during the trial and for a short grace after it", () => {
    expect(storeTakesOrders(open, sub({}), now)).toBe(true);
    const justEnded = sub({ trialEndsAt: new Date(now.getTime() - DAY) });
    expect(storeTakesOrders(open, justEnded, now)).toBe(TRIAL_GRACE_DAYS > 1);
  });

  it("stays open after the 3-day retry and stops 10 days after the first try with no charge (OS-plan-failed)", () => {
    const retried = sub({ trialEndsAt: new Date(now.getTime() - (TRIAL_GRACE_DAYS + 1) * DAY) });
    expect(storeTakesOrders(open, retried, now)).toBe(true);
    const long = sub({ trialEndsAt: new Date(now.getTime() - (PLAN_FAIL_HOLD_DAYS + 1) * DAY) });
    expect(storeTakesOrders(open, long, now)).toBe(false);
  });

  it("a paid or complimentary plan keeps taking orders", () => {
    const past = new Date(now.getTime() - 30 * DAY);
    expect(storeTakesOrders(open, sub({ status: "active", trialEndsAt: past }), now)).toBe(true);
    expect(storeTakesOrders(open, sub({ complimentary: true, trialEndsAt: past }), now)).toBe(true);
  });

  it("a store on hold or waiting for a card takes none", () => {
    expect(storeTakesOrders({ status: "on_hold" }, sub({}), now)).toBe(false);
    expect(storeTakesOrders(open, sub({ status: "pending_card" }), now)).toBe(false);
    expect(storeTakesOrders(open, null, now)).toBe(false);
  });
});

describe("trustedOrigins", () => {
  it("adds www to a bare domain and the bare domain to www", () => {
    expect(trustedOrigins("https://staging.kgosi.shop")).toEqual(["https://staging.kgosi.shop", "https://www.staging.kgosi.shop"]);
    expect(trustedOrigins("https://www.kgosi.shop")).toEqual(["https://www.kgosi.shop", "https://kgosi.shop"]);
  });

  it("leaves localhost alone", () => {
    expect(trustedOrigins("http://localhost:3000")).toEqual(["http://localhost:3000"]);
  });
});
