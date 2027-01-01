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
import { checkRefund, PAYFAST_REFUND_URL, PAYSTACK_REFUND_URL, refundOrder, refundableCents, STALE_SENDING_MS, sendRefund, type RefundFetcher } from "@/lib/shop/refund";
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

  it("treats only a 4xx as refused; a 2xx without success, a 5xx, a timeout and no network are unknown", async () => {
    const store = await pfStore();
    const order = { storeId: store.id, paymentProvider: "payfast", payfastPaymentId: "1234567", paystackTransactionId: null };
    expect(await sendRefund(order, 100, stub(reply(400, { status: "failed", data: { response: "Debit cards can't be refunded" } })).fetcher)).toEqual({ ok: false, reason: "refused", code: "payfast_400" });
    expect(await sendRefund(order, 100, stub(reply(200, { status: "pending" })).fetcher)).toEqual({ ok: false, reason: "unknown", code: "payfast_200" });
    expect(await sendRefund(order, 100, stub(async () => ({ status: 200, json: async () => Promise.reject(new Error("not json")) })).fetcher)).toMatchObject({ ok: false, reason: "unknown", code: "payfast_200" });
    expect(await sendRefund(order, 100, stub(reply(503, {})).fetcher)).toEqual({ ok: false, reason: "unknown", code: "payfast_503" });
    const timeout = Object.assign(new Error("slow"), { name: "TimeoutError" });
    expect(await sendRefund(order, 100, stub(async () => Promise.reject(timeout)).fetcher)).toEqual({ ok: false, reason: "unknown", code: "timeout" });
    expect(await sendRefund(order, 100, stub(async () => Promise.reject(new Error("dns"))).fetcher)).toEqual({ ok: false, reason: "unknown", code: "unreachable" });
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
    expect(await sendRefund(order, 100, stub(reply(200, { status: false })).fetcher)).toEqual({ ok: false, reason: "refused", code: "paystack_200" });
    expect(await sendRefund(order, 100, stub(reply(200, { status: true, data: { status: "failed" } })).fetcher)).toMatchObject({ ok: false, reason: "unknown", code: "paystack_200" });
    expect(await sendRefund(order, 100, stub(reply(200, null)).fetcher)).toMatchObject({ ok: false, reason: "unknown", code: "paystack_200" });
    expect(await sendRefund(order, 100, stub(async () => ({ status: 502, json: async () => Promise.reject(new Error("html")) })).fetcher)).toMatchObject({ ok: false, reason: "unknown", code: "paystack_502" });
    const timeout = Object.assign(new Error("slow"), { name: "TimeoutError" });
    expect(await sendRefund(order, 100, stub(async () => Promise.reject(timeout)).fetcher)).toMatchObject({ ok: false, reason: "unknown", code: "timeout" });
    expect(await sendRefund(order, 100, stub(async () => Promise.reject(new Error("x"))).fetcher)).toMatchObject({ ok: false, reason: "unknown", code: "unreachable" });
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
    // A fetcher that throws outright is unknown: it may have gone.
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
    expect(thrown).toMatchObject({ ok: false, reason: "unknown", code: "unreachable" });
    // PayFast can't be asked, so it stays blocked: no second call.
    const blocked = accept();
    expect(await refundOrder({ storeId: store.id, orderId: order.id, kind: "cancel", byUserId: "u-1", cents: () => 30000, claim: async () => true, fetcher: blocked.fetcher })).toMatchObject({ ok: false, reason: "unknown" });
    expect(blocked.calls).toHaveLength(0);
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

describe("an unknown answer (timeout, no connection, 5xx)", () => {
  const psStore = () => makeStore(`psu${++seq}`, { paystackSecretKey: encryptSecret(fakeKey("sk", "live", "unknownstore")) });
  const psOrder = (storeId: string) => makeOrder(storeId, { paymentProvider: "paystack", payfastPaymentId: null, paystackTransactionId: "4099260516" });
  const timeout = Object.assign(new Error("slow"), { name: "TimeoutError" });
  /** POST: the refund; GET: Paystack's refund list for the transaction. */
  function paystack(post: () => Promise<{ status: number; json(): Promise<unknown> }>, list: () => Promise<{ status: number; json(): Promise<unknown> }>) {
    return stub(async ({ init }) => (init.method === "GET" ? list() : post()));
  }
  const go = (storeId: string, orderId: string, fetcher: RefundFetcher, cents = 20000, now?: Date) =>
    refundOrder({ storeId, orderId, kind: "return", returnId: undefined, byUserId: "u-1", cents: () => cents, claim: async () => true, fetcher, now });
  /** Past the safe time after a try began now. */
  const later = () => new Date(Date.now() + STALE_SENDING_MS + 5000);
  const iso = (ms = 0) => new Date(Date.now() + ms).toISOString();
  const posts = (calls: Call[]) => calls.filter((c) => c.init.method === "POST");
  const gets = (calls: Call[]) => calls.filter((c) => c.init.method === "GET");

  it("a timeout is unknown, counts like sending, and Try again sends nothing until Paystack's list says it didn't go", async () => {
    const store = await psStore();
    const order = await psOrder(store.id);
    const first = paystack(async () => Promise.reject(timeout), reply(200, { status: true, data: [] }));
    expect(await go(store.id, order.id, first.fetcher)).toMatchObject({ ok: false, reason: "unknown", code: "timeout" });
    const row = await prisma.refundAttempt.findFirstOrThrow({ where: { orderId: order.id } });
    expect(row).toMatchObject({ state: "unknown", code: "timeout", doneAt: null });
    // It counts against what can be refunded, like a try in flight.
    expect(await prisma.$transaction((tx) => refundableCents(tx, { id: order.id, totalCents: 50000 }))).toBe(30000);
    // Paystack's answer is unclear (a 5xx on the list): still blocked, no second refund call.
    const unclear = paystack(reply(200, { status: true, data: { status: "pending" } }), reply(503, {}));
    expect(await go(store.id, order.id, unclear.fetcher, 20000, later())).toMatchObject({ ok: false, reason: "unknown" });
    expect(posts(unclear.calls)).toHaveLength(0);
    expect(gets(unclear.calls)).toHaveLength(1);
    const listUrl = new URL(gets(unclear.calls)[0].url);
    expect(`${listUrl.origin}${listUrl.pathname}`).toBe("https://api.paystack.co/refund");
    expect(listUrl.searchParams.get("transaction")).toBe("4099260516");
    expect(listUrl.searchParams.get("currency")).toBe("ZAR");
    expect(String((gets(unclear.calls)[0].init.headers as Record<string, string>).authorization)).toMatch(/^Bearer /);
    // The list says nothing was refunded: not sent, so now the new try goes, once.
    const retry = paystack(reply(200, { status: true, data: { status: "pending" } }), reply(200, { status: true, data: [] }));
    expect((await go(store.id, order.id, retry.fetcher, 20000, later())).ok).toBe(true);
    expect(gets(retry.calls)).toHaveLength(1);
    expect(posts(retry.calls)).toHaveLength(1);
    const rows = await prisma.refundAttempt.findMany({ where: { orderId: order.id }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => [r.state, r.code])).toEqual([
      ["failed", "checked_not_sent"],
      ["sent", "accepted"],
    ]);
  });

  it("a 5xx is unknown; when Paystack's list shows the refund, it is recorded sent and nothing is sent again", async () => {
    const store = await psStore();
    const order = await psOrder(store.id);
    const first = paystack(reply(502, {}), reply(200, { status: true, data: [] }));
    expect(await go(store.id, order.id, first.fetcher)).toMatchObject({ ok: false, reason: "unknown", code: "paystack_502" });
    const check = paystack(reply(200, { status: true, data: { status: "pending" } }), reply(200, { status: true, data: [{ id: 91, amount: 20000, status: "processed", createdAt: iso(1000) }, { amount: 999, status: "failed" }] }));
    expect(await go(store.id, order.id, check.fetcher, 20000, later())).toMatchObject({ ok: true });
    expect(posts(check.calls)).toHaveLength(0);
    expect(await prisma.refundAttempt.findFirstOrThrow({ where: { orderId: order.id } })).toMatchObject({ state: "sent", code: "checked_sent" });
    expect(await prisma.$transaction((tx) => refundableCents(tx, { id: order.id, totalCents: 50000 }))).toBe(30000);
  });

  it("reads Paystack's list strictly: only a clear match moves unknown", async () => {
    const store = await psStore();
    const order = { storeId: store.id, paymentProvider: "paystack", payfastPaymentId: null, paystackTransactionId: "4099260516" };
    const list = (body: unknown, status = 200) => stub(reply(status, body)).fetcher;
    const at = new Date(Date.now() - STALE_SENDING_MS - 1000);
    const t = new Date(at.getTime() + 2000).toISOString();
    const a = { cents: 100, createdAt: at };
    expect(await checkRefund(order, a, 0, list({ status: true, data: [] }))).toBe("not_sent");
    expect(await checkRefund(order, a, 500, list({ status: true, data: [{ amount: 500, status: "processed", createdAt: t }] }))).toBe("not_sent");
    expect(await checkRefund(order, a, 500, list({ status: true, data: [{ amount: 500, status: "processed" }, { amount: 100, status: "pending", createdAt: t }] }))).toBe("sent");
    expect(await checkRefund(order, a, 0, list({ status: true, data: [{ amount: 50, status: "pending" }] }))).toBe("unclear");
    expect(await checkRefund(order, a, 0, list({ status: true, data: [{ amount: "x", status: "pending" }] }))).toBe("unclear");
    // A same-amount refund with no time can't be placed; two in the window can't be told apart.
    expect(await checkRefund(order, a, 0, list({ status: true, data: [{ amount: 100, status: "pending" }] }))).toBe("unclear");
    expect(await checkRefund(order, a, 0, list({ status: true, data: [{ amount: 100, status: "pending", createdAt: t }, { amount: 100, status: "pending", createdAt: t }] }))).toBe("unclear");
    expect(await checkRefund(order, a, 0, list({ status: true, data: Array.from({ length: 100 }, () => ({ amount: 1, status: "failed" })) }))).toBe("unclear");
    expect(await checkRefund(order, a, 0, list({ status: false }))).toBe("unclear");
    expect(await checkRefund(order, a, 0, list({}, 500))).toBe("unclear");
    expect(await checkRefund(order, a, 0, stub(async () => Promise.reject(timeout)).fetcher)).toBe("unclear");
    expect(await checkRefund({ ...order, paystackTransactionId: "bad ref" }, a, 0, list({ status: true, data: [] }))).toBe("unclear");
    expect(await checkRefund({ ...order, storeId: "missing" }, a, 0, list({ status: true, data: [] }))).toBe("unclear");
    // Paystack's own refund id, when the first answer gave one, decides alone.
    const withRef = { ...a, providerRefId: "555" };
    expect(await checkRefund(order, withRef, 0, list({ status: true, data: [{ id: 555, amount: 100, status: "processed", createdAt: t }] }))).toBe("sent");
    expect(await checkRefund(order, withRef, 0, list({ status: true, data: [{ id: 555, amount: 100, status: "failed" }] }))).toBe("not_sent");
    expect(await checkRefund(order, withRef, 0, list({ status: true, data: [{ id: 9, amount: 100, status: "processed", createdAt: t }] }))).toBe("unclear");
    // PayFast documents no refund list for a payment: always unclear.
    const pf = stub(reply(200, { status: true, data: [] }));
    expect(await checkRefund({ ...order, paymentProvider: "payfast", payfastPaymentId: "1234567" }, a, 0, pf.fetcher)).toBe("unclear");
    expect(pf.calls).toHaveLength(0);
    env.PAYSTACK_MODE = "off";
    expect(await checkRefund(order, a, 0, list({ status: true, data: [] }))).toBe("unclear");
  });

  it("never reads Paystack's list sooner than the safe time after the try began", async () => {
    const store = await psStore();
    const order = await psOrder(store.id);
    const first = paystack(async () => Promise.reject(timeout), reply(200, { status: true, data: [] }));
    expect(await go(store.id, order.id, first.fetcher)).toMatchObject({ ok: false, reason: "unknown" });
    const early = paystack(reply(200, { status: true, data: { status: "pending" } }), reply(200, { status: true, data: [] }));
    expect(await go(store.id, order.id, early.fetcher, 20000, new Date(Date.now() + 30_000))).toMatchObject({ ok: false, reason: "unknown", code: "timeout" });
    expect(early.calls).toHaveLength(0);
    // Still unknown and not marked checked: the owner's button stays hidden.
    expect(await prisma.refundAttempt.findFirstOrThrow({ where: { orderId: order.id } })).toMatchObject({ state: "unknown", code: "timeout" });
    expect(await checkRefund(order, { cents: 20000, createdAt: new Date() }, 0, early.fetcher)).toBe("too_soon");
  });

  it("counts a refund the owner made in their Paystack dashboard (and marked here) beside the unknown one", async () => {
    const store = await psStore();
    const order = await psOrder(store.id);
    // The owner refunded a R100 return in their own dashboard and marked it here.
    await prisma.storeReturn.create({
      data: { storeId: store.id, orderId: order.id, status: "refunded", reason: "damaged", askedCents: 10000, refundCents: 10000, refundedByOwner: true, refundedAt: new Date() },
    });
    const first = paystack(reply(502, { status: true, data: { id: 777 } }), reply(200, { status: true, data: [] }));
    expect(await go(store.id, order.id, first.fetcher)).toMatchObject({ ok: false, reason: "unknown" });
    expect((await prisma.refundAttempt.findFirstOrThrow({ where: { orderId: order.id } })).providerRefId).toBe("777");
    const dash = { id: 12, amount: 10000, status: "processed", createdAt: iso(-86_400_000) };
    // Both listed: the owner's is known, ours matches by its id.
    const both = paystack(reply(200, {}), reply(200, { status: true, data: [dash, { id: 777, amount: 20000, status: "processed", createdAt: iso(1000) }] }));
    expect(await go(store.id, order.id, both.fetcher, 20000, later())).toMatchObject({ ok: true });
    expect(posts(both.calls)).toHaveLength(0);
    // Without an id: only the owner's listed, matching what Kgosi knows: not sent.
    const order2 = await psOrder(store.id);
    await prisma.storeReturn.create({ data: { storeId: store.id, orderId: order2.id, status: "refunded", reason: "damaged", askedCents: 10000, refundCents: 10000, refundedByOwner: true, refundedAt: new Date() } });
    await go(store.id, order2.id, paystack(async () => Promise.reject(timeout), reply(200, {})).fetcher);
    const only = paystack(reply(200, {}), reply(200, { status: true, data: [dash] }));
    const attempt2 = await prisma.refundAttempt.findFirstOrThrow({ where: { orderId: order2.id } });
    expect(await checkRefund(order2, { cents: 20000, createdAt: attempt2.createdAt }, 10000, only.fetcher, later())).toBe("not_sent");
    // And with ours in its window too: sent.
    const plus = stub(reply(200, { status: true, data: [dash, { amount: 20000, status: "pending", createdAt: iso(2000) }] }));
    expect(await checkRefund(order2, { cents: 20000, createdAt: attempt2.createdAt }, 10000, plus.fetcher, later())).toBe("sent");
  });

  it("never takes a chance same-amount refund outside the try's window as ours", async () => {
    const store = await psStore();
    const order = await psOrder(store.id);
    await go(store.id, order.id, paystack(async () => Promise.reject(timeout), reply(200, {})).fetcher);
    // A R200 refund made in the dashboard a day before, not marked in Kgosi.
    const chance = paystack(reply(200, {}), reply(200, { status: true, data: [{ id: 3, amount: 20000, status: "processed", createdAt: iso(-86_400_000) }] }));
    expect(await go(store.id, order.id, chance.fetcher, 20000, later())).toMatchObject({ ok: false, reason: "unknown", code: "checked_unclear" });
    expect(posts(chance.calls)).toHaveLength(0);
    expect(await prisma.refundAttempt.findFirstOrThrow({ where: { orderId: order.id } })).toMatchObject({ state: "unknown", code: "checked_unclear" });
  });

  it("a try left sending past the call is checked like an unknown one; another caller's open try blocks", async () => {
    const store = await psStore();
    const order = await psOrder(store.id);
    const old = new Date(Date.now() - STALE_SENDING_MS - 1000);
    await prisma.refundAttempt.create({ data: { storeId: store.id, orderId: order.id, kind: "cancel", cents: 20000, provider: "paystack", byUserId: "u-1", createdAt: old } });
    const other = paystack(reply(200, { status: true, data: { status: "pending" } }), reply(200, { status: true, data: [] }));
    expect(await go(store.id, order.id, other.fetcher)).toEqual({ ok: false, reason: "busy" });
    expect(other.calls).toHaveLength(0);
    const mine = await refundOrder({ storeId: store.id, orderId: order.id, kind: "cancel", byUserId: "u-1", cents: () => 20000, claim: async () => true, fetcher: other.fetcher });
    expect(mine.ok).toBe(true);
    expect(await prisma.refundAttempt.count({ where: { orderId: order.id, state: "sent" } })).toBe(1);
  });
});
