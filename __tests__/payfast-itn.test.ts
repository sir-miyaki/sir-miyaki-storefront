// PayFast payment notices: only a verified notice changes anything, and a
// repeated one changes nothing more.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { dayMonth } from "@/lib/email/owner-emails";
import { encryptSecret } from "@/lib/crypto";
import { paramString, pfEncode, signFields, type Fetcher } from "@/lib/payfast";
import { handleItn, parseItnBody } from "@/lib/shop/itn";
import { cancelPlan } from "@/lib/billing";
import { newReference } from "@/lib/shop/reference";
import { GET, POST } from "@/app/api/payfast/itn/route";

const suffix = randomBytes(4).toString("hex");
const ENV_KEYS = ["PAYFAST_MODE", "PAYFAST_MERCHANT_ID", "PAYFAST_MERCHANT_KEY", "PAYFAST_PASSPHRASE"] as const;
const savedEnv: Record<string, string | undefined> = {};
const storeIds: string[] = [];
const userIds: string[] = [];
const refIds: string[] = [];

const PLATFORM = { id: "10000100", key: "46f0cd694581a", pass: "platform-test-pass" };
const OWN = { id: "10099999", key: "ownkey12345", pass: "store own pass!" };

const valid: Fetcher = vi.fn(async () => ({ ok: true, text: async () => "VALID" }));
const invalid: Fetcher = vi.fn(async () => ({ ok: true, text: async () => "INVALID" }));

function signed(pairs: Array<[string, string]>, passphrase: string): Array<[string, string]> {
  const base = paramString(pairs);
  const sig = createHash("md5").update(`${base}&passphrase=${pfEncode(passphrase)}`).digest("hex");
  return [...pairs, ["signature", sig]];
}

function orderPairs(reference: string, amount: string, status = "COMPLETE", merchantId = OWN.id): Array<[string, string]> {
  return [
    ["m_payment_id", `o_${reference}`],
    ["pf_payment_id", "1089250"],
    ["payment_status", status],
    ["item_name", `Order ${reference} at Test & Co`],
    ["item_description", ""],
    ["amount_gross", amount],
    ["amount_fee", "-2.30"],
    ["amount_net", (Number(amount) - 2.3).toFixed(2)],
    ["name_first", "Thandi"],
    ["email_address", "thandi@example.com"],
    ["merchant_id", merchantId],
  ];
}

let store: { id: string; slug: string };
let productA: { id: string };
let productB: { id: string };

async function newOrder(totalCents = 35000) {
  const reference = newReference();
  refIds.push(reference);
  return prisma.storeOrder.create({
    data: {
      reference,
      storeId: store.id,
      email: "thandi@example.com",
      name: "Thandi",
      address: "1 Test Road",
      subtotalCents: totalCents - 5000,
      deliveryCents: 5000,
      totalCents,
      lines: {
        create: [
          { productId: productA.id, name: "A", unitCents: 10000, qty: 2 },
          { productId: productB.id, name: "B", unitCents: 10000, qty: 3 },
        ],
      },
    },
  });
}

beforeAll(async () => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  process.env.PAYFAST_MODE = "sandbox";
  process.env.PAYFAST_MERCHANT_ID = PLATFORM.id;
  process.env.PAYFAST_MERCHANT_KEY = PLATFORM.key;
  process.env.PAYFAST_PASSPHRASE = PLATFORM.pass;

  store = await prisma.store.create({
    data: {
      slug: `itn-shop-${suffix}`,
      name: "ITN test shop",
      payfastMerchantId: OWN.id,
      payfastMerchantKey: OWN.key,
      payfastPassphrase: encryptSecret(OWN.pass),
      subscription: { create: { plan: "starter", status: "trialing", amountCents: 57500, complimentary: true } },
    },
  });
  storeIds.push(store.id);
  productA = await prisma.storeProduct.create({ data: { storeId: store.id, slug: "a", name: "A", priceCents: 10000, stock: 5 } });
  productB = await prisma.storeProduct.create({ data: { storeId: store.id, slug: "b", name: "B", priceCents: 10000, stock: 2 } });
});

afterAll(async () => {
  await prisma.paymentEvent.deleteMany({ where: { refId: { in: [...refIds, ...storeIds] } } });
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

describe("lib/payfast", () => {
  it("pfEncode matches PHP urlencode", () => {
    expect(pfEncode("a b")).toBe("a+b");
    expect(pfEncode("!")).toBe("%21");
    expect(pfEncode("~")).toBe("%7E");
    expect(pfEncode("*")).toBe("%2A");
    expect(pfEncode("(x)")).toBe("%28x%29");
    expect(pfEncode("it's R5 & up/down")).toBe("it%27s+R5+%26+up%2Fdown");
  });

  it("signFields skips empty values and adds the passphrase", () => {
    const md5 = (s: string) => createHash("md5").update(s).digest("hex");
    expect(signFields([["a", "1"], ["b", ""], ["c", "x y"], ["d", "  "]], null)).toBe(md5("a=1&c=x+y"));
    expect(signFields([["a", "1"]], "p ss")).toBe(md5("a=1&passphrase=p+ss"));
    expect(signFields([["a", "1"], ["signature", "zzz"]], null)).toBe(md5("a=1"));
  });
});

describe("order ITN", () => {
  it("a valid COMPLETE notice marks the order paid and takes stock, once", async () => {
    const order = await newOrder();
    const pairs = signed(orderPairs(order.reference, "350.00"), OWN.pass);
    const first = await handleItn(pairs, { fetcher: valid });
    expect(first).toMatchObject({ kind: "order", valid: true, applied: "order_paid" });

    const paid = await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(paid.status).toBe("paid");
    expect(paid.paidAt).toBeInstanceOf(Date);
    expect(paid.payfastPaymentId).toBe("1089250");
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: productA.id } })).stock).toBe(3);
    // B had 2 in stock and 3 were bought: never below 0.
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: productB.id } })).stock).toBe(0);

    const replay = await handleItn(pairs, { fetcher: valid });
    expect(replay).toMatchObject({ valid: true, applied: "none" });
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: productA.id } })).stock).toBe(3);
    const events = await prisma.paymentEvent.findMany({ where: { refId: order.reference } });
    expect(events).toHaveLength(2);
    for (const e of events) {
      expect(e.valid).toBe(true);
      expect(e.kind).toBe("order");
      expect(e.payload).not.toHaveProperty("signature");
      expect(e.payload).toHaveProperty("amount_gross", "350.00");
    }
  });

  it("takes the stock of the size bought, never below 0, and the product's total too", async () => {
    const tee = await prisma.storeProduct.create({
      data: {
        storeId: store.id,
        slug: "tee",
        name: "Tee",
        priceCents: 10000,
        stock: 5,
        sizes: {
          create: [
            { label: "S", stock: 1, sortOrder: 0 },
            { label: "M", stock: 4, sortOrder: 1 },
          ],
        },
      },
    });
    const reference = newReference();
    refIds.push(reference);
    const order = await prisma.storeOrder.create({
      data: {
        reference,
        storeId: store.id,
        email: "thandi@example.com",
        name: "Thandi",
        address: "1 Test Road",
        subtotalCents: 40000,
        deliveryCents: 0,
        totalCents: 40000,
        lines: {
          create: [
            { productId: tee.id, name: "Tee", size: "M", unitCents: 10000, qty: 2 },
            // Two small ones bought while one was left: the size goes to 0, not below.
            { productId: tee.id, name: "Tee", size: "S", unitCents: 10000, qty: 2 },
          ],
        },
      },
    });
    const pairs = signed(orderPairs(order.reference, "400.00"), OWN.pass);
    expect(await handleItn(pairs, { fetcher: valid })).toMatchObject({ valid: true, applied: "order_paid" });
    const sizes = await prisma.storeProductSize.findMany({ where: { productId: tee.id }, orderBy: { sortOrder: "asc" } });
    expect(sizes.map((x) => [x.label, x.stock])).toEqual([
      ["S", 0],
      ["M", 2],
    ]);
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: tee.id } })).stock).toBe(1);

    // A replay takes nothing more.
    expect(await handleItn(pairs, { fetcher: valid })).toMatchObject({ applied: "none" });
    expect((await prisma.storeProductSize.findFirstOrThrow({ where: { productId: tee.id, label: "M" } })).stock).toBe(2);
  });

  it("bad signature, wrong amount, wrong merchant and an unconfirmed notice change nothing", async () => {
    await prisma.storeProduct.update({ where: { id: productA.id }, data: { stock: 5 } });
    const order = await newOrder();
    const cases: Array<[string, Array<[string, string]>, Fetcher]> = [
      ["bad_signature", signed(orderPairs(order.reference, "350.00"), "wrong-pass"), valid],
      ["bad_signature", signed(orderPairs(order.reference, "350.00"), PLATFORM.pass), valid],
      ["wrong_amount", signed(orderPairs(order.reference, "1.00"), OWN.pass), valid],
      ["wrong_merchant", signed(orderPairs(order.reference, "350.00", "COMPLETE", PLATFORM.id), OWN.pass), valid],
      ["not_confirmed", signed(orderPairs(order.reference, "350.00"), OWN.pass), invalid],
    ];
    const tampered = signed(orderPairs(order.reference, "350.00"), OWN.pass).map(
      ([k, v]) => (k === "amount_gross" ? [k, "349.00"] : [k, v]) as [string, string],
    );
    cases.push(["bad_signature", tampered, valid]);

    for (const [reason, pairs, fetcher] of cases) {
      const out = await handleItn(pairs, { fetcher });
      expect(out).toMatchObject({ valid: false, reason });
    }
    const still = await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(still.status).toBe("pending_payment");
    expect(still.paidAt).toBeNull();
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: productA.id } })).stock).toBe(5);
    // Only notices that pass every check are kept.
    expect(await prisma.paymentEvent.count({ where: { refId: order.reference } })).toBe(0);
  });

  it("a valid FAILED notice fails a pending order", async () => {
    const order = await newOrder();
    const out = await handleItn(signed(orderPairs(order.reference, "350.00", "FAILED"), OWN.pass), { fetcher: valid });
    expect(out.applied).toBe("order_failed");
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("failed");
  });

  it("unknown references are recorded as invalid", async () => {
    const ref = `junk-${suffix}`;
    refIds.push(ref, "KG-ZZZZZZZZZZ");
    const out = await handleItn(signed([["m_payment_id", ref], ["merchant_id", OWN.id]], OWN.pass), { fetcher: valid });
    expect(out).toMatchObject({ kind: "unknown", valid: false });
    const missing = await handleItn(signed(orderPairs("KG-ZZZZZZZZZZ", "1.00"), OWN.pass), { fetcher: valid });
    expect(missing).toMatchObject({ kind: "order", valid: false, reason: "unknown_order" });
  });
});

describe("subscription ITN", () => {
  it("the first notice (R0) puts the card on file, CANCELLED cancels", async () => {
    const user = await prisma.user.create({
      data: { id: `itn-user-${suffix}`, name: "Owner", email: `itn-owner-${suffix}@example.com` },
    });
    userIds.push(user.id);
    const s = await prisma.store.create({
      data: {
        slug: `itn-sub-${suffix}`,
        name: "ITN plan shop",
        members: { create: { userId: user.id, role: "owner" } },
        subscription: { create: { plan: "starter", status: "pending_card", amountCents: 57500, trialEndsAt: new Date(Date.now() + 14 * 86_400_000) } },
      },
    });
    storeIds.push(s.id);
    const pfPayment = String(8_000_000_000 + Math.floor(Math.random() * 1e9));
    const subPairs = (amount: string, status: string, sig = PLATFORM.pass): Array<[string, string]> =>
      signed(
        [
          ["m_payment_id", `s_${s.id}`],
          ["pf_payment_id", pfPayment],
          ["payment_status", status],
          ["item_name", "Kgosi Starter plan"],
          ["amount_gross", amount],
          ["merchant_id", PLATFORM.id],
          ["token", "test-token-0000-0000-000000000001"],
        ],
        sig,
      );

    // A R575 notice before the card is on file is the wrong amount.
    expect(await handleItn(subPairs("575.00", "COMPLETE"), { fetcher: valid })).toMatchObject({ valid: false, reason: "wrong_amount" });

    const first = await handleItn(subPairs("0.00", "COMPLETE"), { fetcher: valid });
    expect(first).toMatchObject({ kind: "subscription", valid: true, applied: "card_added" });
    const sub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } });
    expect(sub.status).toBe("trialing");
    expect(sub.cardAddedAt).toBeInstanceOf(Date);
    expect(sub.payfastToken).toBe("test-token-0000-0000-000000000001");
    const mails = await prisma.emailOutbox.findMany({ where: { storeId: s.id } });
    expect(mails).toHaveLength(2);
    expect(mails.map((m) => m.kind).sort()).toEqual(["trial_reminder", "trial_terms"]);

    // Nothing unverified is kept: a wrong amount or a bad signature records no payment.
    expect(await handleItn(subPairs("1.00", "COMPLETE"), { fetcher: valid })).toMatchObject({ valid: false, reason: "wrong_amount" });
    expect(await handleItn(subPairs("575.00", "COMPLETE", "not-the-passphrase"), { fetcher: valid })).toMatchObject({ valid: false });
    expect(await prisma.planPayment.count({ where: { storeId: s.id } })).toBe(0);

    // A monthly charge keeps the payment once, with PayFast's id (FP-billing).
    expect(await handleItn(subPairs("575.00", "COMPLETE"), { fetcher: valid })).toMatchObject({ valid: true, applied: "charge_succeeded" });
    expect(await handleItn(subPairs("575.00", "COMPLETE"), { fetcher: valid })).toMatchObject({ valid: true, applied: "charge_succeeded" });
    const payments = await prisma.planPayment.findMany({ where: { storeId: s.id } });
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({ plan: "starter", amountCents: 57500, pfPaymentId: pfPayment, refundDue: false });

    // A failed charge (EM-plan-failed) goes to the owner for the first failed
    // try only: PayFast's retry notice sends nothing more.
    expect(await handleItn(subPairs("575.00", "FAILED"), { fetcher: valid })).toMatchObject({ valid: true, applied: "charge_failed" });
    expect(await handleItn(subPairs("575.00", "FAILED"), { fetcher: valid })).toMatchObject({ valid: true, applied: "charge_failed" });
    const failed = await prisma.emailOutbox.findMany({ where: { storeId: s.id, kind: "plan_failed" } });
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ to: user.email, subject: "Your R575 plan payment didn’t go through" });
    expect(failed[0].body).toContain("PayFast couldn’t take R575 for your Starter plan on ");
    // The first failed try is kept (the hold day doesn't move); the store stays open.
    const failedSub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } });
    expect(failedSub.chargeFailedAt).toBeInstanceOf(Date);
    // The retry and hold dates count from that first try.
    const plus = (days: number) => dayMonth(new Date(failedSub.chargeFailedAt!.getTime() + days * 86_400_000));
    expect(failed[0].body).toContain(`PayFast tries again on ${plus(3)}`);
    expect(failed[0].body).toContain(`If it still fails on ${plus(10)}`);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: s.id } })).status).toBe("open");
    // A failed notice that isn't signed right queues nothing.
    expect(await handleItn(subPairs("575.00", "FAILED", "not-the-passphrase"), { fetcher: valid })).toMatchObject({ valid: false });

    const cancelled = await handleItn(subPairs("575.00", "CANCELLED"), { fetcher: valid });
    expect(cancelled).toMatchObject({ valid: true, applied: "subscription_cancelled" });
    const after = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } });
    expect(after.status).toBe("cancelled");
    expect(after.cancelledBy).toBe("payfast");
    expect(after.cancelledAt).toBeInstanceOf(Date);
    // EM-plan-cancelled-payfast: once, with the end of the paid month.
    const pfMails = await prisma.emailOutbox.findMany({ where: { storeId: s.id, kind: "plan_cancelled_payfast" } });
    expect(pfMails).toHaveLength(1);
    expect(pfMails[0]).toMatchObject({ to: user.email, subject: "Your Kgosi plan is cancelled" });
    expect(pfMails[0].body).toContain(`Your Starter plan for ITN plan shop was cancelled on PayFast on ${dayMonth(after.cancelledAt!)}, so no more money is taken.`);
    expect(pfMails[0].body).toContain(`Start your plan again before ${dayMonth(after.paidUntil!)} and your store stays open.`);
    expect(await handleItn(subPairs("575.00", "CANCELLED"), { fetcher: valid })).toMatchObject({ applied: "none" });
    expect(await prisma.emailOutbox.count({ where: { storeId: s.id, kind: { startsWith: "plan_cancelled" } } })).toBe(1);

    // A charge that still arrives for a cancelled plan doesn't bring it back.
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await handleItn(subPairs("575.00", "COMPLETE"), { fetcher: valid });
    expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } })).status).toBe("cancelled");
    expect(errors).toHaveBeenCalled();
    errors.mockRestore();
  });

  it("CANCELLED during the free trial sends the trial email's PayFast line (approved 29 Dec)", async () => {
    const user = await prisma.user.create({ data: { id: `itn-tuser-${suffix}`, name: "Owner", email: `itn-towner-${suffix}@example.com` } });
    userIds.push(user.id);
    const trialEnd = new Date(Date.now() + 9 * 86_400_000);
    const s = await prisma.store.create({
      data: {
        slug: `itn-tsub-${suffix}`,
        name: "ITN trial shop",
        members: { create: { userId: user.id, role: "owner" } },
        subscription: { create: { plan: "starter", status: "trialing", amountCents: 57500, cardAddedAt: new Date(), trialEndsAt: trialEnd } },
      },
    });
    storeIds.push(s.id);
    const pairs = signed(
      [
        ["m_payment_id", `s_${s.id}`],
        ["pf_payment_id", String(8_000_000_000 + Math.floor(Math.random() * 1e9))],
        ["payment_status", "CANCELLED"],
        ["item_name", "Kgosi Starter plan"],
        ["amount_gross", "575.00"],
        ["merchant_id", PLATFORM.id],
      ],
      PLATFORM.pass,
    );
    expect(await handleItn(pairs, { fetcher: valid })).toMatchObject({ valid: true, applied: "subscription_cancelled" });
    const after = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } });
    const mails = await prisma.emailOutbox.findMany({ where: { storeId: s.id, kind: { startsWith: "plan_cancelled" } } });
    expect(mails.map((m) => m.kind)).toEqual(["plan_cancelled_trial"]);
    expect(mails[0].body).toContain(`Your Starter plan was cancelled on PayFast on ${dayMonth(after.cancelledAt!)}, during your free trial. Nothing was charged.`);
    expect(mails[0].body).toContain(`Your store goes on hold on ${dayMonth(trialEnd)}, when the trial ends.`);
  });

  it("an owner's cancel PayFast didn't confirm waits for its notice, then sends the owner's cancel email once (FH-done-pending)", async () => {
    const user = await prisma.user.create({ data: { id: `itn-puser-${suffix}`, name: "Owner", email: `itn-powner-${suffix}@example.com` } });
    userIds.push(user.id);
    const s = await prisma.store.create({
      data: {
        slug: `itn-pend-${suffix}`,
        name: "ITN pending shop",
        members: { create: { userId: user.id, role: "owner" } },
        subscription: { create: { plan: "starter", status: "trialing", amountCents: 57500, cardAddedAt: new Date(), payfastToken: `pf-pend-${suffix}`, trialEndsAt: new Date(Date.now() + 9 * 86_400_000) } },
      },
    });
    storeIds.push(s.id);
    const realFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response("", { status: 500 })) as typeof fetch;
    try {
      expect(await cancelPlan(s.id, user.id)).toEqual({ ok: true, payfastCancelled: false });
    } finally {
      globalThis.fetch = realFetch;
    }
    const mails = () => prisma.emailOutbox.findMany({ where: { storeId: s.id, kind: { startsWith: "plan_cancelled" } } });
    expect(await mails()).toHaveLength(0);
    expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } })).payfastCancelPendingAt).toBeInstanceOf(Date);

    const notice = () =>
      signed(
        [
          ["m_payment_id", `s_${s.id}`],
          ["pf_payment_id", String(8_000_000_000 + Math.floor(Math.random() * 1e9))],
          ["payment_status", "CANCELLED"],
          ["item_name", "Kgosi Starter plan"],
          ["amount_gross", "575.00"],
          ["merchant_id", PLATFORM.id],
        ],
        PLATFORM.pass,
      );
    // An unverified notice confirms nothing.
    expect(await handleItn(notice(), { fetcher: invalid })).toMatchObject({ valid: false });
    expect(await mails()).toHaveLength(0);
    expect(await handleItn(notice(), { fetcher: valid })).toMatchObject({ valid: true, applied: "cancel_confirmed" });
    const after = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } });
    expect(after).toMatchObject({ status: "cancelled", cancelledBy: user.id, payfastCancelPendingAt: null });
    expect((await mails()).map((m) => m.kind)).toEqual(["plan_cancelled_trial"]);
    expect((await mails())[0].to).toBe(user.email);
    // A second notice sends nothing more.
    expect(await handleItn(notice(), { fetcher: valid })).toMatchObject({ valid: true, applied: "none" });
    expect(await mails()).toHaveLength(1);
  });

  it("a card that lands after the owner cancelled stays cancelled and is stopped at PayFast", async () => {
    const s = await prisma.store.create({
      data: {
        slug: `itn-late-${suffix}`,
        name: "ITN late card shop",
        subscription: {
          create: {
            plan: "starter",
            status: "cancelled",
            cancelledAt: new Date(),
            cancelledBy: "owner",
            amountCents: 57500,
            trialEndsAt: new Date(Date.now() + 14 * 86_400_000),
          },
        },
      },
    });
    storeIds.push(s.id);
    const calls: string[] = [];
    const fetcher: Fetcher = vi.fn(async (url: string) => {
      calls.push(url);
      return { ok: true, text: async () => (url.includes("/subscriptions/") ? "{}" : "VALID") };
    });
    const pairs = signed(
      [
        ["m_payment_id", `s_${s.id}`],
        ["pf_payment_id", "2000002"],
        ["payment_status", "COMPLETE"],
        ["item_name", "Kgosi Starter plan"],
        ["amount_gross", "0.00"],
        ["merchant_id", PLATFORM.id],
        ["token", "test-token-0000-0000-000000000002"],
      ],
      PLATFORM.pass,
    );
    expect(await handleItn(pairs, { fetcher })).toMatchObject({ valid: true, applied: "card_added" });
    const sub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } });
    expect(sub.status).toBe("cancelled");
    expect(sub.cardAddedAt).toBeInstanceOf(Date);
    expect(calls.some((u) => u.includes("/subscriptions/test-token-0000-0000-000000000002/cancel"))).toBe(true);
    expect(await prisma.emailOutbox.count({ where: { storeId: s.id } })).toBe(0);
  });
});

describe("ITN route", () => {
  it("GET is 405, a huge body is 413, anything else is an empty 200", async () => {
    expect(GET().status).toBe(405);
    const big = new Request("http://localhost/api/payfast/itn", { method: "POST", body: "a=" + "x".repeat(11 * 1024) });
    expect((await POST(big)).status).toBe(413);

    const ref = `route-${suffix}`;
    refIds.push(ref);
    const res = await POST(
      new Request("http://localhost/api/payfast/itn", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: `m_payment_id=${ref}&payment_status=COMPLETE&signature=abc`,
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("");
    // An unsigned notice for an unknown reference leaves nothing in the database.
    expect(await prisma.paymentEvent.count({ where: { refId: ref } })).toBe(0);
  });

  it("answers 500 when the store's saved passphrase can't be opened, so PayFast retries", async () => {
    const env = process.env as Record<string, string | undefined>;
    const savedKey = env.DATA_ENCRYPTION_KEY;
    const original = (await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).payfastPassphrase;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      // Saved with DATA_ENCRYPTION_KEY, which then goes missing.
      env.DATA_ENCRYPTION_KEY = "z".repeat(40);
      await prisma.store.update({ where: { id: store.id }, data: { payfastPassphrase: encryptSecret(OWN.pass) } });
      delete env.DATA_ENCRYPTION_KEY;
      const order = await newOrder();
      const res = await POST(
        new Request("http://localhost/api/payfast/itn", {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: `m_payment_id=o_${order.reference}&payment_status=COMPLETE`,
        }),
      );
      expect(res.status).toBe(500);
      expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("pending_payment");
    } finally {
      spy.mockRestore();
      if (savedKey === undefined) delete env.DATA_ENCRYPTION_KEY;
      else env.DATA_ENCRYPTION_KEY = savedKey;
      await prisma.store.update({ where: { id: store.id }, data: { payfastPassphrase: original } });
    }
  });

  it("keeps the posted order of fields", () => {
    expect(parseItnBody("b=2&a=1+1&c=")).toEqual([
      ["b", "2"],
      ["a", "1 1"],
      ["c", ""],
    ]);
  });
});
