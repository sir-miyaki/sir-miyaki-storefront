// lib/shop/refund.ts: the refund call to the store's own PayFast or Paystack
// (fetch always stubbed: no test reaches either company; the address,
// headers and body are checked) and refundOrder, the money-safety wrapper
// (the order row locked, the amount re-checked, one try in flight, a history
// line per try). Rows carry a random suffix and are removed in afterAll.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { apiSignature } from "@/lib/payfast";
import { PAYFAST_REFUND_URL, PAYSTACK_REFUND_URL, refundOrder, sendRefund, type RefundFetcher } from "@/lib/shop/refund";
import { fakeKey } from "./support/fake-keys";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const env = process.env as Record<string, string | undefined>;
const saved = { key: env.DATA_ENCRYPTION_KEY, pf: env.PAYFAST_MODE, ps: env.PAYSTACK_MODE };
const storeIds: string[] = [];
let seq = 0;

type Call = { url: string; init: RequestInit };
function stub(answer: (c: Call) => Promise<{ status: number; json(): Promise<unknown> }>) {
  const calls: Call[] = [];
  const fetcher: RefundFetcher = async (url, init) => {
    calls.push({ url, init });
    return answer({ url, init });
  };
  return { calls, fetcher };
}
const reply = (status: number, body: unknown) => async () => ({ status, json: async () => body });

async function makeStore(tag: string, data: Record<string, unknown> = {}) {
  const store = await prisma.store.create({ data: { slug: `rf-${tag}-${SUFFIX}`, name: `Rf ${tag}`, status: "open", ...data } });
  storeIds.push(store.id);
  return store;
}
async function makeOrder(storeId: string, extra: Record<string, unknown> = {}) {
  return prisma.storeOrder.create({
    data: {
      reference: `KR-${SUFFIX}${++seq}`,
      storeId,
      email: "thabo@example.test",
      name: "Thabo Pule",
      address: "12 Main Rd",
      subtotalCents: 50000,
      totalCents: 50000,
      status: "paid",
      payfastPaymentId: "1234567",
      ...extra,
    },
  });
}

beforeEach(() => {
  env.DATA_ENCRYPTION_KEY = "k".repeat(20) + randomBytes(16).toString("hex");
  env.PAYFAST_MODE = "live";
  env.PAYSTACK_MODE = "live";
});
afterEach(() => {
  for (const [k, v] of [["DATA_ENCRYPTION_KEY", saved.key], ["PAYFAST_MODE", saved.pf], ["PAYSTACK_MODE", saved.ps]] as const) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
  vi.restoreAllMocks();
});
afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
});

const pfStore = () => makeStore(`pf${++seq}`, { payfastMerchantId: "10000100", payfastMerchantKey: "test-merchant-key", payfastPassphrase: encryptSecret("my phrase") });

describe("PayFast", () => {
  it("asks PayFast's refund call, signed, for the payment id and the amount in cents", async () => {
    const store = await pfStore();
    const { calls, fetcher } = stub(reply(200, { code: 200, status: "success", data: { response: { status: "COMPLETE" } } }));
    const order = { storeId: store.id, paymentProvider: "payfast", payfastPaymentId: "1234567", paystackTransactionId: null };
    expect(await sendRefund(order, 24000, fetcher)).toEqual({ ok: true, code: "accepted" });
    expect(calls).toHaveLength(1);
    const { url, init } = calls[0];
    expect(url).toBe(`${PAYFAST_REFUND_URL}1234567`);
    expect(url).toBe("https://api.payfast.co.za/refunds/1234567");
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const h = init.headers as Record<string, string>;
    expect(h["merchant-id"]).toBe("10000100");
    expect(h.version).toBe("v1");
    expect(h.timestamp).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+00:00$/);
    expect(init.body).toBe("amount=24000&notify_buyer=0");
    const values = { "merchant-id": "10000100", version: "v1", timestamp: h.timestamp, amount: "24000", notify_buyer: "0" };
    expect(h.signature).toBe(apiSignature(values, "my phrase"));
    // The passphrase is never sent.
    expect(JSON.stringify(init)).not.toContain("my phrase");
  });

  it("treats a refusal (a debit card, too old), a 2xx without success, a timeout and no network as failures", async () => {
    const store = await pfStore();
    const order = { storeId: store.id, paymentProvider: "payfast", payfastPaymentId: "1234567", paystackTransactionId: null };
    expect(await sendRefund(order, 100, stub(reply(400, { status: "failed", data: { response: "Debit cards can't be refunded" } })).fetcher)).toEqual({ ok: false, reason: "refused", code: "payfast_400" });
    expect(await sendRefund(order, 100, stub(reply(200, { status: "pending" })).fetcher)).toEqual({ ok: false, reason: "refused", code: "payfast_200" });
    expect(await sendRefund(order, 100, stub(async () => ({ status: 200, json: async () => Promise.reject(new Error("not json")) })).fetcher)).toMatchObject({ ok: false, code: "payfast_200" });
    const timeout = Object.assign(new Error("slow"), { name: "TimeoutError" });
    expect(await sendRefund(order, 100, stub(async () => Promise.reject(timeout)).fetcher)).toEqual({ ok: false, reason: "refused", code: "timeout" });
    expect(await sendRefund(order, 100, stub(async () => Promise.reject(new Error("dns"))).fetcher)).toEqual({ ok: false, reason: "refused", code: "unreachable" });
  });

  it("never calls PayFast's sandbox (no refunds there), an unlinked store or a bad payment id", async () => {
    const store = await pfStore();
    const { calls, fetcher } = stub(reply(200, { status: "success" }));
    const order = { storeId: store.id, paymentProvider: "payfast", payfastPaymentId: "1234567", paystackTransactionId: null };
    env.PAYFAST_MODE = "sandbox";
    expect(await sendRefund(order, 100, fetcher)).toEqual({ ok: false, reason: "not_available", code: "sandbox" });
    env.PAYFAST_MODE = "off";
    expect(await sendRefund(order, 100, fetcher)).toMatchObject({ ok: false, code: "not_linked" });
    env.PAYFAST_MODE = "live";
    expect(await sendRefund({ ...order, payfastPaymentId: "../x" }, 100, fetcher)).toMatchObject({ ok: false, code: "no_payment_id" });
    expect(await sendRefund({ ...order, payfastPaymentId: null }, 100, fetcher)).toMatchObject({ ok: false, code: "no_payment_id" });
    const bare = await makeStore(`bare${++seq}`);
    expect(await sendRefund({ ...order, storeId: bare.id }, 100, fetcher)).toMatchObject({ ok: false, code: "not_linked" });
    expect(await sendRefund({ ...order, storeId: "missing" }, 100, fetcher)).toMatchObject({ ok: false, code: "not_linked" });
    expect(await sendRefund(order, 0, fetcher)).toMatchObject({ ok: false, code: "bad_amount" });
    expect(await sendRefund(order, 1.5, fetcher)).toMatchObject({ ok: false, code: "bad_amount" });
    expect(await sendRefund({ ...order, paymentProvider: "yoco" }, 100, fetcher)).toMatchObject({ ok: false, code: "not_linked" });
    expect(calls).toHaveLength(0);
  });
});

describe("Paystack", () => {
  it("asks Paystack's refund call with the store's own secret key, the transaction and cents", async () => {
    const key = fakeKey("sk", "live", "refundstore");
    const store = await makeStore(`ps${++seq}`, { paystackSecretKey: encryptSecret(key) });
    const { calls, fetcher } = stub(reply(200, { status: true, message: "Refund has been queued for processing", data: { status: "pending" } }));
    const order = { storeId: store.id, paymentProvider: "paystack", payfastPaymentId: null, paystackTransactionId: "KG-ABC-X4P9" };
    expect(await sendRefund(order, 38000, fetcher)).toEqual({ ok: true, code: "accepted" });
    expect(calls[0].url).toBe(PAYSTACK_REFUND_URL);
    expect(calls[0].url).toBe("https://api.paystack.co/refund");
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe(`Bearer ${key}`);
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ transaction: "KG-ABC-X4P9", amount: 38000 });
    for (const state of ["processing", "processed"]) expect((await sendRefund(order, 100, stub(reply(200, { status: true, data: { status: state } })).fetcher)).ok).toBe(true);
  });

  it("works with test keys in test mode, and fails on refusals, odd answers, timeouts and a wrong-mode key", async () => {
    env.PAYSTACK_MODE = "sandbox";
    const store = await makeStore(`pst${++seq}`, { paystackSecretKey: encryptSecret(fakeKey("sk", "test", "refundstore")) });
    const order = { storeId: store.id, paymentProvider: "paystack", payfastPaymentId: null, paystackTransactionId: "4099260516" };
    expect((await sendRefund(order, 100, stub(reply(200, { status: true, data: { status: "pending" } })).fetcher)).ok).toBe(true);
    expect(await sendRefund(order, 100, stub(reply(400, { status: false, message: "Transaction has been fully reversed" })).fetcher)).toEqual({ ok: false, reason: "refused", code: "paystack_400" });
    expect(await sendRefund(order, 100, stub(reply(200, { status: true, data: { status: "failed" } })).fetcher)).toMatchObject({ ok: false, code: "paystack_200" });
    expect(await sendRefund(order, 100, stub(reply(200, null)).fetcher)).toMatchObject({ ok: false, code: "paystack_200" });
    expect(await sendRefund(order, 100, stub(async () => ({ status: 502, json: async () => Promise.reject(new Error("html")) })).fetcher)).toMatchObject({ ok: false, code: "paystack_502" });
    const timeout = Object.assign(new Error("slow"), { name: "TimeoutError" });
    expect(await sendRefund(order, 100, stub(async () => Promise.reject(timeout)).fetcher)).toMatchObject({ ok: false, code: "timeout" });
    expect(await sendRefund(order, 100, stub(async () => Promise.reject(new Error("x"))).fetcher)).toMatchObject({ ok: false, code: "unreachable" });
    const { calls, fetcher } = stub(reply(200, { status: true, data: { status: "pending" } }));
    expect(await sendRefund({ ...order, paystackTransactionId: "bad ref" }, 100, fetcher)).toMatchObject({ code: "no_payment_id" });
    env.PAYSTACK_MODE = "live";
    expect(await sendRefund(order, 100, fetcher)).toMatchObject({ ok: false, code: "not_linked" });
    env.PAYSTACK_MODE = "off";
    expect(await sendRefund(order, 100, fetcher)).toMatchObject({ ok: false, code: "not_linked" });
    env.PAYSTACK_MODE = "live";
    expect(await sendRefund({ ...order, storeId: "missing" }, 100, fetcher)).toMatchObject({ code: "not_linked" });
    expect(calls).toHaveLength(0);
  });
});

describe("refundOrder", () => {
  const accept = () => stub(reply(200, { status: "success" }));

  it("writes a sending line under the lock, then records the answer with who and how much", async () => {
    const store = await pfStore();
    const order = await makeOrder(store.id);
    const { calls, fetcher } = accept();
    const res = await refundOrder({ storeId: store.id, orderId: order.id, kind: "cancel", byUserId: "u-1", cents: () => 20000, claim: async () => true, fetcher });
    expect(res.ok).toBe(true);
    expect(calls).toHaveLength(1);
    const rows = await prisma.refundAttempt.findMany({ where: { orderId: order.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ storeId: store.id, kind: "cancel", cents: 20000, provider: "payfast", byUserId: "u-1", state: "sent", code: "accepted" });
    expect(rows[0].doneAt).not.toBeNull();
    // A refused second try is kept as failed, and counts for nothing.
    const refused = await refundOrder({ storeId: store.id, orderId: order.id, kind: "cancel", byUserId: "u-1", cents: () => 30000, claim: async () => true, fetcher: stub(reply(400, {})).fetcher });
    expect(refused).toMatchObject({ ok: false, reason: "failed", code: "payfast_400" });
    // A fetcher that throws outright is a failure too.
    const thrown = await refundOrder({
      storeId: store.id,
      orderId: order.id,
      kind: "cancel",
      byUserId: "u-1",
      cents: () => 30000,
      claim: async () => true,
      fetcher: () => {
        throw new Error("boom");
      },
    });
    expect(thrown).toMatchObject({ ok: false, reason: "failed", code: "unreachable" });
    expect((await refundOrder({ storeId: store.id, orderId: order.id, kind: "cancel", byUserId: "u-1", cents: () => 30000, claim: async () => true, fetcher })).ok).toBe(true);
  });

  it("never refunds more than was paid less what was refunded, marked refunded or is in flight", async () => {
    const store = await pfStore();
    const order = await makeOrder(store.id);
    const { calls, fetcher } = accept();
    const go = (cents: number) => refundOrder({ storeId: store.id, orderId: order.id, kind: "return", byUserId: "u-1", cents: () => cents, claim: async () => true, fetcher });
    expect(await go(50001)).toEqual({ ok: false, reason: "over" });
    expect(await go(0)).toEqual({ ok: false, reason: "over" });
    expect(await go(-5)).toEqual({ ok: false, reason: "over" });
    expect((await go(30000)).ok).toBe(true);
    expect(await go(20001)).toEqual({ ok: false, reason: "over" });
    // The owner's own refund, marked here, counts too.
    const order2 = await makeOrder(store.id);
    await prisma.storeReturn.create({ data: { storeId: store.id, orderId: order2.id, reason: "other", askedCents: 40000, status: "refunded", refundCents: 40000, refundedByOwner: true } });
    expect(await refundOrder({ storeId: store.id, orderId: order2.id, kind: "return", byUserId: "u-1", cents: () => 10001, claim: async () => true, fetcher })).toEqual({ ok: false, reason: "over" });
    // A try left sending (the server stopped) blocks the next, never retried.
    const order3 = await makeOrder(store.id);
    await prisma.refundAttempt.create({ data: { storeId: store.id, orderId: order3.id, kind: "cancel", cents: 100, provider: "payfast", byUserId: "u-1" } });
    expect(await refundOrder({ storeId: store.id, orderId: order3.id, kind: "cancel", byUserId: "u-1", cents: () => 100, claim: async () => true, fetcher })).toEqual({ ok: false, reason: "busy" });
    expect(calls).toHaveLength(1);
  });

  it("only one of two refunds at the same moment is sent (the row lock)", async () => {
    const store = await pfStore();
    const order = await makeOrder(store.id);
    const { calls, fetcher } = stub(async () => {
      await new Promise((r) => setTimeout(r, 100));
      return { status: 200, json: async () => ({ status: "success" }) };
    });
    // The claim waits, so without the lock both would read "nothing in flight".
    const claim = async () => {
      await new Promise((r) => setTimeout(r, 50));
      return true;
    };
    const go = () => refundOrder({ storeId: store.id, orderId: order.id, kind: "return", byUserId: "u-1", cents: (o) => o.totalCents, claim, fetcher });
    const results = await Promise.all([go(), go()]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok).map((r) => r.reason)).toEqual([expect.stringMatching(/^(busy|over)$/)]);
    expect(calls).toHaveLength(1);
    expect(await prisma.refundAttempt.count({ where: { orderId: order.id } })).toBe(1);
  });

  it("is scoped to the store, and stops when the caller's claim does", async () => {
    const store = await pfStore();
    const other = await pfStore();
    const order = await makeOrder(store.id);
    const { calls, fetcher } = accept();
    expect(await refundOrder({ storeId: other.id, orderId: order.id, kind: "return", byUserId: "u-1", cents: () => 100, claim: async () => true, fetcher })).toEqual({ ok: false, reason: "not_found" });
    expect(await refundOrder({ storeId: store.id, orderId: order.id, kind: "return", byUserId: "u-1", cents: () => 100, claim: async () => false, fetcher })).toEqual({ ok: false, reason: "claim" });
    expect(calls).toHaveLength(0);
    expect(await prisma.refundAttempt.count({ where: { orderId: order.id } })).toBe(0);
  });
});
