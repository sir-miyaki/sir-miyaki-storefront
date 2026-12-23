// Paystack store orders: placing an order for a Paystack store, sending the
// shopper to Paystack, and marking the order paid only after Paystack itself
// confirms the payment. Covers repeated, late, wrong-amount, wrong-currency,
// failed and badly signed notices, and PayFast notices for Paystack orders.
// Paystack is answered by a stand-in; nothing leaves the machine.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { paramString, pfEncode, type Fetcher as PayfastFetcher } from "@/lib/payfast";
import { accountIdOf, type Fetcher } from "@/lib/paystack";
import { placeOrder } from "@/lib/shop/checkout";
import { handleItn } from "@/lib/shop/itn";
import {
  ATTEMPT_REUSE_MS,
  MAX_ATTEMPTS,
  confirmOnReturn,
  confirmPaystackReference,
  handlePaystackWebhook,
  isAttemptReference,
  newAttemptReference,
  startPaystackPayment,
} from "@/lib/shop/paystack";
import { newReference } from "@/lib/shop/reference";
import { resetStorePaystackWarning, storePaystack, StoredPaystackKeyUnreadable } from "@/lib/store-paystack";
import { orderProvider, storeCanTakePayments, storeProvider } from "@/lib/store-payments";
import { resetRateLimits } from "@/lib/rate-limit";
import { GET, POST } from "@/app/pay/paystack/[store]/route";
import { fakeKey } from "./support/fake-keys";

const SUFFIX = randomBytes(4).toString("hex");
const ENV_KEYS = [
  "PAYSTACK_MODE",
  "PAYSTACK_SECRET_KEY",
  "PAYFAST_MODE",
  "PAYFAST_MERCHANT_ID",
  "PAYFAST_MERCHANT_KEY",
  "BETTER_AUTH_URL",
  "RATE_LIMIT",
] as const;
const savedEnv: Record<string, string | undefined> = {};
const storeIds: string[] = [];
const refs: string[] = [];

// Obviously fake keys in Paystack's format.
const OWN_KEY = fakeKey("sk", "test", "ownstore");
const PLATFORM_KEY = fakeKey("sk", "test", "platform");
const BASE = "https://shop.example.test";

type Row = { id: string; slug: string };
let shop: Row; // Paystack, its own test key
let pfShop: Row; // PayFast, its own account
let product: { id: string };
let sized: { id: string };

const CHECKOUT = "https://checkout.paystack.com/abc123";

/** A stand-in for Paystack's API that records each call. */
function paystack(opts: {
  init?: (body: Record<string, unknown>) => { status: number; body: unknown };
  verify?: (reference: string) => { status: number; body: unknown };
}) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const f: Fetcher = async (url, init) => {
    calls.push({ url, init });
    let r: { status: number; body: unknown } = { status: 500, body: null };
    if (url.endsWith("/transaction/initialize") && opts.init) r = opts.init(JSON.parse(String(init.body)));
    const m = url.match(/\/transaction\/verify\/(.+)$/);
    if (m && opts.verify) r = opts.verify(decodeURIComponent(m[1]));
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body };
  };
  return { f, calls };
}

const startOk = (body: Record<string, unknown>) => ({
  status: 200,
  body: { status: true, data: { authorization_url: CHECKOUT, access_code: "abc123", reference: body.reference } },
});

const tx = (reference: string, over: Record<string, unknown> = {}) => ({
  status: 200,
  body: { status: true, data: { id: 4099260516, status: "success", reference, amount: 35000, currency: "ZAR", ...over } },
});

async function newOrder(storeId = shop.id, provider = "paystack", totalCents = 35000, status = "pending_payment") {
  const reference = newReference();
  refs.push(reference);
  return prisma.storeOrder.create({
    data: {
      reference,
      storeId,
      status,
      paymentProvider: provider,
      email: "thandi@example.test",
      name: "Thandi",
      address: "1 Test Road",
      subtotalCents: totalCents - 5000,
      deliveryCents: 5000,
      totalCents,
      lines: {
        create: [
          { productId: product.id, name: "Mug", unitCents: 10000, qty: 2 },
          { productId: sized.id, name: "Tee", size: "M", unitCents: 10000, qty: 1 },
        ],
      },
    },
    include: { lines: true },
  });
}

async function attemptFor(orderId: string, reference: string, at = new Date(), key = OWN_KEY) {
  return prisma.paystackAttempt.create({ data: { reference, orderId, authorizationUrl: CHECKOUT, createdAt: at, accountId: accountIdOf(key) } });
}

const loadStore = (id: string) => prisma.store.findUniqueOrThrow({ where: { id } });
const statusOf = async (id: string) => (await prisma.storeOrder.findUniqueOrThrow({ where: { id } })).status;
const sign = (body: string, key = OWN_KEY) => createHmac("sha512", key).update(body).digest("hex");
const notice = (reference: string, event = "charge.success") =>
  JSON.stringify({ event, data: { reference, status: "success", amount: 35000, currency: "ZAR" } });

beforeAll(async () => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  process.env.PAYSTACK_MODE = "sandbox";
  process.env.PAYSTACK_SECRET_KEY = PLATFORM_KEY;
  process.env.PAYFAST_MODE = "sandbox";
  process.env.BETTER_AUTH_URL = BASE;
  const plan = { create: { plan: "starter", status: "trialing", amountCents: 57500, complimentary: true } };
  shop = await prisma.store.create({
    data: { slug: `ps-shop-${SUFFIX}`, name: "Paystack test shop", paymentProvider: "paystack", paystackSecretKey: encryptSecret(OWN_KEY), subscription: plan },
  });
  pfShop = await prisma.store.create({
    data: { slug: `ps-pf-${SUFFIX}`, name: "PayFast test shop", payfastMerchantId: "test-m-1", payfastMerchantKey: "test-k-1", subscription: plan },
  });
  storeIds.push(shop.id, pfShop.id);
  product = await prisma.storeProduct.create({ data: { storeId: shop.id, slug: "mug", name: "Mug", priceCents: 10000, stock: 50 } });
  sized = await prisma.storeProduct.create({
    data: { storeId: shop.id, slug: "tee", name: "Tee", priceCents: 10000, stock: 50, sizes: { create: [{ label: "M", stock: 25 }, { label: "L", stock: 25 }] } },
  });
});

beforeEach(() => {
  resetRateLimits();
});

afterAll(async () => {
  await prisma.paymentEvent.deleteMany({ where: { refId: { in: refs } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

describe("which company a store pays through", () => {
  it("reads the store's and the order's company, PayFast for anything unknown", () => {
    expect(storeProvider({ paymentProvider: "paystack" })).toBe("paystack");
    expect(storeProvider({ paymentProvider: "payfast" })).toBe("payfast");
    expect(storeProvider({ paymentProvider: "stripe" })).toBe("payfast");
    expect(orderProvider({ paymentProvider: "paystack" })).toBe("paystack");
    expect(orderProvider({ paymentProvider: "" })).toBe("payfast");
  });

  it("uses the store's own key, falls back to Kgosi's test key only in sandbox, and never mixes test and live", async () => {
    const own = await loadStore(shop.id);
    expect(storePaystack(own)).toEqual({ creds: { secretKey: OWN_KEY, mode: "sandbox" }, source: "own" });
    expect(storeCanTakePayments(own)).toBe(true);

    // A store set to Kgosi's sandbox, or with no key, uses Kgosi's test key.
    expect(storePaystack({ ...own, usePlatformSandbox: true })).toEqual({ creds: { secretKey: PLATFORM_KEY, mode: "sandbox" }, source: "kgosi_sandbox" });
    expect(storePaystack({ ...own, paystackSecretKey: null })).toMatchObject({ source: "kgosi_sandbox" });

    // A live key saved on staging takes nothing.
    expect(storePaystack({ ...own, paystackSecretKey: encryptSecret(fakeKey("sk", "live", "ownstore")) })).toEqual({ creds: null, source: "own" });

    process.env.PAYSTACK_MODE = "live";
    try {
      // In live mode Kgosi's test key is never used, and a test key takes nothing.
      expect(storePaystack({ ...own, paystackSecretKey: null })).toEqual({ creds: null, source: "none" });
      expect(storePaystack(own)).toEqual({ creds: null, source: "own" });
      expect(storePaystack({ ...own, paystackSecretKey: encryptSecret(fakeKey("sk", "live", "ownstore")) }).creds?.mode).toBe("live");
    } finally {
      process.env.PAYSTACK_MODE = "sandbox";
    }
    process.env.PAYSTACK_MODE = "off";
    try {
      expect(storePaystack(own)).toEqual({ creds: null, source: "none" });
      expect(storeCanTakePayments(own)).toBe(false);
    } finally {
      process.env.PAYSTACK_MODE = "sandbox";
    }
  });

  it("closes checkout when a saved key can't be opened, and fails loudly for payment checks", async () => {
    const own = await loadStore(shop.id);
    const broken = { ...own, paystackSecretKey: "v1:not:a:sealedvalue" };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    resetStorePaystackWarning();
    expect(storePaystack(broken)).toEqual({ creds: null, source: "own", unreadable: true });
    expect(storePaystack(broken)).toEqual({ creds: null, source: "own", unreadable: true });
    expect(log).toHaveBeenCalledTimes(1); // said once, not on every page
    expect(() => storePaystack(broken, { strict: true })).toThrow(StoredPaystackKeyUnreadable);
    log.mockRestore();
  });

  it("a PayFast store keeps checking its PayFast account", async () => {
    const pf = await loadStore(pfShop.id);
    expect(storeCanTakePayments(pf)).toBe(true);
    // No account of its own and no Kgosi sandbox account: no payments.
    expect(storeCanTakePayments({ ...pf, payfastMerchantId: null })).toBe(false);
    // With Kgosi's PayFast sandbox account set, it pays into that, as before.
    process.env.PAYFAST_MERCHANT_ID = "test-platform-1";
    process.env.PAYFAST_MERCHANT_KEY = "test-platform-key";
    try {
      expect(storeCanTakePayments({ ...pf, payfastMerchantId: null })).toBe(true);
    } finally {
      delete process.env.PAYFAST_MERCHANT_ID;
      delete process.env.PAYFAST_MERCHANT_KEY;
    }
  });
});

describe("placing an order", () => {
  it("records Paystack on a Paystack store's order and takes no stock yet", async () => {
    const r = await placeOrder(shop.slug, {
      name: "Sipho",
      email: `s-${SUFFIX}@example.test`,
      phone: "",
      address: "2 Test Road",
      lines: [{ productId: product.id, qty: 1 }],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    refs.push(r.reference);
    const order = await prisma.storeOrder.findUniqueOrThrow({ where: { reference: r.reference } });
    expect(order).toMatchObject({ paymentProvider: "paystack", status: "pending_payment" });
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(50);
  });

  it("refuses orders when the store's Paystack account can't take payments", async () => {
    process.env.PAYSTACK_MODE = "off";
    try {
      const r = await placeOrder(shop.slug, { name: "S", email: "s@example.test", phone: "", address: "x", lines: [{ productId: product.id, qty: 1 }] });
      expect(r).toEqual({ ok: false, error: "This store isn't taking orders yet." });
    } finally {
      process.env.PAYSTACK_MODE = "sandbox";
    }
  });
});

describe("sending the shopper to Paystack", () => {
  it("makes one reference per trip, from the order's own reference", () => {
    const ref = newAttemptReference("KG-ABCDEFGHJK");
    expect(ref).toMatch(/^KG-ABCDEFGHJK-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/);
    expect(isAttemptReference(ref)).toBe(true);
    expect(isAttemptReference("KG-ABCDEFGHJK")).toBe(false);
    expect(isAttemptReference("KG-ABCDEFGHJK-0000")).toBe(false);
  });

  it("starts a trip with the order's amount and a return address, then reuses it for a while", async () => {
    const order = await newOrder();
    const ps = paystack({ init: startOk });
    const store = await loadStore(shop.id);
    const first = await startPaystackPayment(store, order, { fetcher: ps.f });
    expect(first).toEqual({ ok: true, checkoutUrl: CHECKOUT });
    const sent = JSON.parse(String(ps.calls[0].init.body));
    expect(sent).toMatchObject({ amount: 35000, currency: "ZAR", email: "thandi@example.test", callback_url: `${BASE}/${shop.slug}/order/${order.reference}` });
    expect(sent.reference.startsWith(`${order.reference}-`)).toBe(true);
    expect((ps.calls[0].init.headers as Record<string, string>).authorization).toBe(`Bearer ${OWN_KEY}`);
    expect(await prisma.paystackAttempt.count({ where: { orderId: order.id } })).toBe(1);

    // Reloading the page soon after goes back to the same checkout.
    expect(await startPaystackPayment(store, order, { fetcher: ps.f, now: () => Date.now() + 60_000 })).toEqual(first);
    expect(ps.calls).toHaveLength(1);
  });

  it("checks the last trip before starting a new one, and stops if it already paid", async () => {
    const order = await newOrder();
    const old = await attemptFor(order.id, newAttemptReference(order.reference), new Date(Date.now() - ATTEMPT_REUSE_MS - 1000));
    const store = await loadStore(shop.id);

    // The old trip was abandoned: a new trip starts.
    const abandoned = paystack({ init: startOk, verify: (r) => tx(r, { status: "abandoned" }) });
    expect(await startPaystackPayment(store, order, { fetcher: abandoned.f })).toMatchObject({ ok: true });
    expect(abandoned.calls.map((c) => c.url.split("/").slice(-2).join("/"))).toEqual([`verify/${old.reference}`, "transaction/initialize"]);

    // An order whose last trip paid is marked paid, and no new trip starts.
    const order2 = await newOrder();
    await attemptFor(order2.id, newAttemptReference(order2.reference), new Date(Date.now() - ATTEMPT_REUSE_MS - 1000));
    const paidOld = paystack({ init: startOk, verify: (r) => tx(r) });
    expect(await startPaystackPayment(store, order2, { fetcher: paidOld.f })).toEqual({ ok: false, reason: "paid" });
    expect(await statusOf(order2.id)).toBe("paid");
    expect(paidOld.calls.some((c) => c.url.endsWith("/initialize"))).toBe(false);
  });

  it("checks every earlier trip, not only the newest, before starting a new one", async () => {
    const order = await newOrder();
    const long = Date.now() - ATTEMPT_REUSE_MS - 1000;
    const oldest = newAttemptReference(order.reference);
    await attemptFor(order.id, oldest, new Date(long - 60_000));
    await attemptFor(order.id, newAttemptReference(order.reference), new Date(long));
    // Only the oldest page was paid (it was still open in another tab).
    const ps = paystack({ init: startOk, verify: (r) => tx(r, { status: r === oldest ? "success" : "abandoned" }) });
    expect(await startPaystackPayment(await loadStore(shop.id), order, { fetcher: ps.f })).toEqual({ ok: false, reason: "paid" });
    expect(await statusOf(order.id)).toBe("paid");
    expect(ps.calls.some((c) => c.url.endsWith("/initialize"))).toBe(false);
  });

  it("starts no new trip for an order that stopped waiting meanwhile", async () => {
    const order = await newOrder();
    await attemptFor(order.id, newAttemptReference(order.reference), new Date(Date.now() - ATTEMPT_REUSE_MS - 1000));
    await prisma.storeOrder.update({ where: { id: order.id }, data: { status: "cancelled" } });
    const ps = paystack({ init: startOk, verify: (r) => tx(r, { status: "abandoned" }) });
    // The caller still holds the order as it was when the page loaded.
    expect(await startPaystackPayment(await loadStore(shop.id), order, { fetcher: ps.f })).toEqual({ ok: false, reason: "not_waiting" });
    expect(ps.calls.some((c) => c.url.endsWith("/initialize"))).toBe(false);
  });

  it("two pay-page loads at once start one trip", async () => {
    const order = await newOrder();
    let inits = 0;
    const ps = paystack({
      init: (body) => {
        inits += 1;
        return startOk(body);
      },
    });
    const slow: Fetcher = async (url, init) => {
      await new Promise((r) => setTimeout(r, 50));
      return ps.f(url, init);
    };
    const store = await loadStore(shop.id);
    const [a, b] = await Promise.all([startPaystackPayment(store, order, { fetcher: slow }), startPaystackPayment(store, order, { fetcher: slow })]);
    expect(a).toEqual({ ok: true, checkoutUrl: CHECKOUT });
    expect(b).toEqual(a);
    expect(inits).toBe(1);
    expect(await prisma.paystackAttempt.count({ where: { orderId: order.id } })).toBe(1);
  });

  it("five pay-page loads at once still start one trip", async () => {
    const order = await newOrder();
    let inits = 0;
    const ps = paystack({
      init: (body) => {
        inits += 1;
        return startOk(body);
      },
    });
    const slow: Fetcher = async (url, init) => {
      await new Promise((r) => setTimeout(r, 100));
      return ps.f(url, init);
    };
    const store = await loadStore(shop.id);
    const results = await Promise.all(Array.from({ length: 5 }, () => startPaystackPayment(store, order, { fetcher: slow })));
    expect(results.every((r) => r.ok && r.checkoutUrl === CHECKOUT)).toBe(true);
    expect(inits).toBe(1);
    expect(await prisma.paystackAttempt.count({ where: { orderId: order.id } })).toBe(1);
    // The lease is given back once the trip has started.
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).paystackStartUntil).toBeNull();
  });

  it("waits for another request that is starting a trip, and gives up after a moment", async () => {
    const order = await newOrder();
    await prisma.storeOrder.update({ where: { id: order.id }, data: { paystackStartUntil: new Date(Date.now() + 60_000) } });
    const ps = paystack({ init: startOk });
    expect(await startPaystackPayment(await loadStore(shop.id), order, { fetcher: ps.f, waitMs: 500 })).toEqual({ ok: false, reason: "busy" });
    expect(ps.calls).toHaveLength(0);
    // A lease left behind by a request that died runs out, and the next one starts the trip.
    await prisma.storeOrder.update({ where: { id: order.id }, data: { paystackStartUntil: new Date(Date.now() - 1000) } });
    expect(await startPaystackPayment(await loadStore(shop.id), order, { fetcher: ps.f })).toMatchObject({ ok: true });
  });

  it("gives back only its own lease, never one another request took after it ran out", async () => {
    const order = await newOrder();
    // While this request starts its trip, its lease runs out and another request takes the order.
    let theirs: Date | null = null;
    const ps = paystack({
      init: (body) => {
        theirs = new Date(Date.now() + 60_000);
        return startOk(body);
      },
    });
    const takeOver: Fetcher = async (url, init) => {
      const r = await ps.f(url, init);
      if (theirs) await prisma.storeOrder.update({ where: { id: order.id }, data: { paystackStartUntil: theirs } });
      return r;
    };
    expect(await startPaystackPayment(await loadStore(shop.id), order, { fetcher: takeOver })).toMatchObject({ ok: true });
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).paystackStartUntil).toEqual(theirs);
  });

  it("gives the lease back when Paystack won't start", async () => {
    const order = await newOrder();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const refused = paystack({ init: () => ({ status: 500, body: null }) });
    expect(await startPaystackPayment(await loadStore(shop.id), order, { fetcher: refused.f })).toEqual({ ok: false, reason: "unavailable" });
    warn.mockRestore();
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).paystackStartUntil).toBeNull();
  });

  it("starts a new trip when the store's Paystack account changed since the last one", async () => {
    const order = await newOrder();
    await attemptFor(order.id, newAttemptReference(order.reference), new Date(), fakeKey("sk", "test", "oldaccount"));
    const ps = paystack({ init: startOk });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await startPaystackPayment(await loadStore(shop.id), order, { fetcher: ps.f })).toMatchObject({ ok: true });
    warn.mockRestore();
    expect(ps.calls.filter((c) => c.url.endsWith("/initialize"))).toHaveLength(1);
    const latest = await prisma.paystackAttempt.findFirstOrThrow({ where: { orderId: order.id }, orderBy: { createdAt: "desc" } });
    expect(latest.accountId).toBe(accountIdOf(OWN_KEY));
  });

  it("stops after too many trips for one order", async () => {
    const order = await newOrder();
    const long = new Date(Date.now() - ATTEMPT_REUSE_MS - 1000);
    for (let i = 0; i < MAX_ATTEMPTS; i++) await attemptFor(order.id, `${order.reference}-${"ABCDEFGHJKMN"[i]}AAA`, long);
    const ps = paystack({ init: startOk, verify: (r) => tx(r, { status: "abandoned" }) });
    expect(await startPaystackPayment(await loadStore(shop.id), order, { fetcher: ps.f })).toEqual({ ok: false, reason: "too_many" });
    expect(ps.calls.some((c) => c.url.endsWith("/initialize"))).toBe(false);
  });

  it("starts nothing for a settled order, a PayFast order, a closed account or when Paystack won't start", async () => {
    const store = await loadStore(shop.id);
    const ps = paystack({ init: startOk });
    const paid = await newOrder(shop.id, "paystack", 35000, "paid");
    expect(await startPaystackPayment(store, paid, { fetcher: ps.f })).toEqual({ ok: false, reason: "not_waiting" });
    const pfOrder = await newOrder(shop.id, "payfast");
    expect(await startPaystackPayment(store, pfOrder, { fetcher: ps.f })).toEqual({ ok: false, reason: "not_waiting" });
    expect(ps.calls).toHaveLength(0);

    process.env.PAYSTACK_MODE = "off";
    try {
      expect(await startPaystackPayment(store, await newOrder(), { fetcher: ps.f })).toEqual({ ok: false, reason: "closed" });
    } finally {
      process.env.PAYSTACK_MODE = "sandbox";
    }

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const refused = paystack({ init: () => ({ status: 400, body: { status: false } }) });
    const order = await newOrder();
    expect(await startPaystackPayment(store, order, { fetcher: refused.f })).toEqual({ ok: false, reason: "unavailable" });
    expect(await prisma.paystackAttempt.count({ where: { orderId: order.id } })).toBe(0);
    warn.mockRestore();
  });

  it("starts again with new characters when a reference clashes with an earlier trip", async () => {
    const order = await newOrder();
    const other = await newOrder();
    const clash = `${order.reference}-ZZZZ`;
    await attemptFor(other.id, clash);
    const fresh = `${order.reference}-YYYY`;
    const made = [clash, fresh];
    const ps = paystack({ init: startOk });
    const r = await startPaystackPayment(await loadStore(shop.id), order, { fetcher: ps.f, makeReference: () => made.shift()! });
    expect(r).toMatchObject({ ok: true });
    // The clashing reference is never sent to Paystack.
    expect(ps.calls).toHaveLength(1);
    const attempts = await prisma.paystackAttempt.findMany({ where: { orderId: order.id } });
    expect(attempts.map((a) => a.reference)).toEqual([fresh]);
  });

  it("gives up after three clashes in a row", async () => {
    const order = await newOrder();
    const other = await newOrder();
    const clash = `${order.reference}-XXXX`;
    await attemptFor(other.id, clash);
    const ps = paystack({ init: startOk });
    expect(await startPaystackPayment(await loadStore(shop.id), order, { fetcher: ps.f, makeReference: () => clash })).toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(ps.calls).toHaveLength(0);
  });
});

describe("confirming a payment with Paystack", () => {
  it("marks the order paid and takes stock only for a success in rand for exactly the order's amount, once", async () => {
    const order = await newOrder();
    const ref = newAttemptReference(order.reference);
    await attemptFor(order.id, ref);
    const before = (await prisma.storeProductSize.findFirstOrThrow({ where: { productId: sized.id, label: "M" } })).stock;
    const mugBefore = (await prisma.storeProduct.findUniqueOrThrow({ where: { id: product.id } })).stock;

    const ps = paystack({ verify: (r) => tx(r) });
    expect(await confirmPaystackReference(ref, { fetcher: ps.f, via: "webhook" })).toEqual({
      refId: order.reference,
      valid: true,
      reason: "ok",
      applied: "order_paid",
    });
    const paid = await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(paid).toMatchObject({ status: "paid", paystackTransactionId: "4099260516", payfastPaymentId: null });
    expect(paid.paidAt).toBeInstanceOf(Date);
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(mugBefore - 2);
    expect((await prisma.storeProductSize.findFirstOrThrow({ where: { productId: sized.id, label: "M" } })).stock).toBe(before - 1);
    expect((ps.calls[0].init.headers as Record<string, string>).authorization).toBe(`Bearer ${OWN_KEY}`);

    // A repeat (Paystack resends, or the shopper comes back) changes nothing more.
    expect(await confirmPaystackReference(ref, { fetcher: ps.f, via: "return" })).toMatchObject({ valid: true, applied: "none" });
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(mugBefore - 2);

    // One record of the payment, with no customer or card details.
    const events = await prisma.paymentEvent.findMany({ where: { refId: order.reference } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: "order", valid: true, reason: "paystack:ok:order_paid" });
    expect(JSON.stringify(events[0].payload)).not.toMatch(/thandi|authorization|card|email/i);
  });

  it("two notices at once mark the order paid only once", async () => {
    const order = await newOrder();
    const ref = newAttemptReference(order.reference);
    await attemptFor(order.id, ref);
    const mugBefore = (await prisma.storeProduct.findUniqueOrThrow({ where: { id: product.id } })).stock;
    const ps = paystack({ verify: (r) => tx(r) });
    const both = await Promise.all([
      confirmPaystackReference(ref, { fetcher: ps.f, via: "webhook" }),
      confirmPaystackReference(ref, { fetcher: ps.f, via: "return" }),
    ]);
    expect(both.filter((o) => o.applied === "order_paid")).toHaveLength(1);
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(mugBefore - 2);
  });

  it("refuses a wrong amount, another currency or another reference, and keeps the order waiting", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const [over, reason] of [
      [{ amount: 100 }, "wrong_amount"],
      [{ amount: 35001 }, "wrong_amount"],
      [{ currency: "NGN" }, "wrong_currency"],
      [{ reference: "KG-OTHERORDER-AAAA" }, "wrong_reference"],
    ] as const) {
      const order = await newOrder();
      const ref = newAttemptReference(order.reference);
      await attemptFor(order.id, ref);
      const ps = paystack({ verify: (r) => tx(r, over) });
      expect(await confirmPaystackReference(ref, { fetcher: ps.f, via: "webhook" })).toMatchObject({ valid: false, reason, applied: "none" });
      expect(await statusOf(order.id)).toBe("pending_payment");
      const events = await prisma.paymentEvent.findMany({ where: { refId: order.reference } });
      expect(events[0]).toMatchObject({ valid: false, reason: `paystack:${reason}` });
    }
    warn.mockRestore();
  });

  it("leaves the order waiting after a declined card, an abandoned page or a payment still going", async () => {
    for (const status of ["failed", "abandoned", "ongoing", "pending", "reversed"]) {
      const order = await newOrder();
      const ref = newAttemptReference(order.reference);
      await attemptFor(order.id, ref);
      expect(await confirmPaystackReference(ref, { fetcher: paystack({ verify: (r) => tx(r, { status }) }).f, via: "return" })).toMatchObject({
        valid: true,
        applied: "none",
      });
      expect(await statusOf(order.id)).toBe("pending_payment");
    }
  });

  it("a success after a declined card on the same order still pays it", async () => {
    const order = await newOrder();
    const ref = newAttemptReference(order.reference);
    await attemptFor(order.id, ref);
    await confirmPaystackReference(ref, { fetcher: paystack({ verify: (r) => tx(r, { status: "failed" }) }).f, via: "return" });
    expect(await confirmPaystackReference(ref, { fetcher: paystack({ verify: (r) => tx(r) }).f, via: "webhook" })).toMatchObject({ applied: "order_paid" });
  });

  it("accepts a charge that includes Paystack's fee when the amount asked for is exact", async () => {
    const order = await newOrder();
    const ref = newAttemptReference(order.reference);
    await attemptFor(order.id, ref);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // The amount asked for is wrong: refused, even though the charge covers the order.
    expect(
      await confirmPaystackReference(ref, { fetcher: paystack({ verify: (r) => tx(r, { amount: 36000, requested_amount: 34000 }) }).f, via: "return" }),
    ).toMatchObject({ valid: false, reason: "wrong_amount" });
    // A charge below the order is refused whatever was asked.
    expect(
      await confirmPaystackReference(ref, { fetcher: paystack({ verify: (r) => tx(r, { amount: 34000, requested_amount: 35000 }) }).f, via: "return" }),
    ).toMatchObject({ valid: false, reason: "wrong_amount" });
    warn.mockRestore();
    expect(
      await confirmPaystackReference(ref, { fetcher: paystack({ verify: (r) => tx(r, { amount: 35525, requested_amount: 35000 }) }).f, via: "return" }),
    ).toMatchObject({ valid: true, applied: "order_paid" });
  });

  it("keeps a second payment on a paid order for a refund, taking stock only once", async () => {
    const order = await newOrder();
    const first = newAttemptReference(order.reference);
    const second = newAttemptReference(order.reference);
    await attemptFor(order.id, first, new Date(Date.now() - 60_000));
    await attemptFor(order.id, second);
    const mugBefore = (await prisma.storeProduct.findUniqueOrThrow({ where: { id: product.id } })).stock;
    expect(await confirmPaystackReference(first, { fetcher: paystack({ verify: (r) => tx(r, { id: 111 }) }).f, via: "webhook" })).toMatchObject({ applied: "order_paid" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await confirmPaystackReference(second, { fetcher: paystack({ verify: (r) => tx(r, { id: 222 }) }).f, via: "webhook" })).toMatchObject({
      valid: true,
      reason: "duplicate_payment",
      applied: "none",
    });
    warn.mockRestore();
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(mugBefore - 2);
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).paystackTransactionId).toBe("111");
    const reasons = (await prisma.paymentEvent.findMany({ where: { refId: order.reference }, orderBy: { createdAt: "asc" } })).map((e) => e.reason);
    expect(reasons).toEqual(["paystack:ok:order_paid", "paystack:duplicate_payment"]);
  });

  it("keeps each refund-needing payment once, however often it is checked", async () => {
    const order = await newOrder(shop.id, "paystack", 35000, "cancelled");
    const ref = newAttemptReference(order.reference);
    await attemptFor(order.id, ref);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const ps = paystack({ verify: (r) => tx(r) });
    for (let i = 0; i < 3; i++) await confirmPaystackReference(ref, { fetcher: ps.f, via: i ? "return" : "webhook" });
    // A notice and the shopper's return at the same moment still log it once.
    await Promise.all([
      confirmPaystackReference(ref, { fetcher: ps.f, via: "webhook" }),
      confirmPaystackReference(ref, { fetcher: ps.f, via: "return" }),
      confirmPaystackReference(ref, { fetcher: ps.f, via: "return" }),
    ]);
    warn.mockRestore();
    expect(await prisma.paymentEvent.count({ where: { refId: order.reference } })).toBe(1);
  });

  it("uses the reference as the payment's id when Paystack gives none, and still spots a second payment", async () => {
    const order = await newOrder();
    const first = newAttemptReference(order.reference);
    const second = newAttemptReference(order.reference);
    await attemptFor(order.id, first);
    await attemptFor(order.id, second);
    expect(await confirmPaystackReference(first, { fetcher: paystack({ verify: (r) => tx(r, { id: null }) }).f, via: "webhook" })).toMatchObject({ applied: "order_paid" });
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).paystackTransactionId).toBe(first);
    // The same payment again is nothing new.
    expect(await confirmPaystackReference(first, { fetcher: paystack({ verify: (r) => tx(r, { id: null }) }).f, via: "return" })).toMatchObject({ reason: "ok", applied: "none" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await confirmPaystackReference(second, { fetcher: paystack({ verify: (r) => tx(r, { id: null }) }).f, via: "return" })).toMatchObject({ reason: "duplicate_payment" });
    warn.mockRestore();
  });

  it("can't confirm a trip started with an account the store no longer uses", async () => {
    const order = await newOrder();
    const ref = newAttemptReference(order.reference);
    await attemptFor(order.id, ref, new Date(), fakeKey("sk", "test", "oldaccount"));
    const ps = paystack({ verify: (r) => tx(r) });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await confirmPaystackReference(ref, { fetcher: ps.f, via: "webhook" })).toMatchObject({ valid: false, reason: "account_changed" });
    warn.mockRestore();
    expect(ps.calls).toHaveLength(0);
    expect(await statusOf(order.id)).toBe("pending_payment");
  });

  it("doesn't reopen a cancelled order when money arrives late, and says it needs a refund", async () => {
    const order = await newOrder(shop.id, "paystack", 35000, "cancelled");
    const ref = newAttemptReference(order.reference);
    await attemptFor(order.id, ref);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await confirmPaystackReference(ref, { fetcher: paystack({ verify: (r) => tx(r) }).f, via: "webhook" })).toMatchObject({
      valid: true,
      applied: "none",
    });
    expect(await statusOf(order.id)).toBe("cancelled");
    expect(warn.mock.calls.some(([m]) => String(m).includes("refund"))).toBe(true);
    warn.mockRestore();
    // Kept where it can be found later, with the amount and Paystack's id.
    const events = await prisma.paymentEvent.findMany({ where: { refId: order.reference } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ valid: true, reason: "paystack:needs_refund" });
    expect(events[0].payload).toMatchObject({ amount: 35000, transaction_id: "4099260516", currency: "ZAR" });
  });

  it("changes nothing for unknown references, PayFast orders, a closed account or when Paystack can't be asked", async () => {
    const ps = paystack({ verify: (r) => tx(r) });
    expect(await confirmPaystackReference("KG-ABCDEFGHJK-AAAA", { fetcher: ps.f, via: "webhook" })).toMatchObject({ valid: false, reason: "unknown_reference" });
    expect(await confirmPaystackReference("not-ours", { fetcher: ps.f, via: "webhook" })).toMatchObject({ valid: false, reason: "unknown_reference" });

    const pfOrder = await newOrder(shop.id, "payfast");
    const pfRef = newAttemptReference(pfOrder.reference);
    await attemptFor(pfOrder.id, pfRef);
    expect(await confirmPaystackReference(pfRef, { fetcher: ps.f, via: "webhook" })).toMatchObject({ valid: false, reason: "wrong_provider" });
    expect(ps.calls).toHaveLength(0);

    const order = await newOrder();
    const ref = newAttemptReference(order.reference);
    await attemptFor(order.id, ref);
    process.env.PAYSTACK_MODE = "off";
    try {
      expect(await confirmPaystackReference(ref, { fetcher: ps.f, via: "webhook" })).toMatchObject({ valid: false, reason: "no_account" });
    } finally {
      process.env.PAYSTACK_MODE = "sandbox";
    }
    const down: Fetcher = async () => {
      throw new Error("timeout");
    };
    expect(await confirmPaystackReference(ref, { fetcher: down, via: "return" })).toMatchObject({ valid: false, reason: "not_confirmed:network" });
    expect(await statusOf(order.id)).toBe("pending_payment");
  });

  it("on the shopper's return checks the trip Paystack named, else the newest, and never throws", async () => {
    const named = await newOrder();
    const older = newAttemptReference(named.reference);
    await attemptFor(named.id, older, new Date(Date.now() - 60_000));
    await attemptFor(named.id, newAttemptReference(named.reference));
    const seen = paystack({ verify: (r) => tx(r) });
    expect(await confirmOnReturn(named.id, { reference: older, fetcher: seen.f })).toMatchObject({ applied: "order_paid" });
    expect(seen.calls[0].url.endsWith(`/verify/${older}`)).toBe(true);
    // A reference from another order is ignored: the newest trip of this order is checked.
    const otherOrder = await newOrder();
    const theirs = newAttemptReference(otherOrder.reference);
    await attemptFor(otherOrder.id, theirs);

    const order = await newOrder();
    expect(await confirmOnReturn(order.id)).toBeNull(); // no trip yet
    await attemptFor(order.id, newAttemptReference(order.reference), new Date(Date.now() - 60_000));
    const newest = newAttemptReference(order.reference);
    await attemptFor(order.id, newest);
    const ps = paystack({ verify: (r) => tx(r) });
    expect(await confirmOnReturn(order.id, { reference: theirs, fetcher: ps.f })).toMatchObject({ applied: "order_paid" });
    expect(ps.calls[0].url.endsWith(`/verify/${newest}`)).toBe(true);
    expect(await statusOf(otherOrder.id)).toBe("pending_payment");

    // A key that can't be opened is logged, not thrown at the shopper.
    const other = await newOrder();
    await attemptFor(other.id, newAttemptReference(other.reference));
    await prisma.store.update({ where: { id: shop.id }, data: { paystackSecretKey: "v1:broken:value:x" } });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await confirmOnReturn(other.id, { fetcher: ps.f })).toBeNull();
      expect(log).toHaveBeenCalled();
    } finally {
      log.mockRestore();
      await prisma.store.update({ where: { id: shop.id }, data: { paystackSecretKey: encryptSecret(OWN_KEY) } });
    }
  });
});

describe("Paystack's notices", () => {
  const hook = (body: string, sig: string | null, fetcher: Fetcher, slug = shop.slug) => handlePaystackWebhook(slug, body, sig, { fetcher });

  it("a notice signed with the store's key prompts a check, and only the check marks the order paid", async () => {
    const order = await newOrder();
    const ref = newAttemptReference(order.reference);
    await attemptFor(order.id, ref);
    const body = notice(ref);

    // Paystack, asked directly, says it isn't paid: the notice alone changes nothing.
    const notPaid = paystack({ verify: (r) => tx(r, { status: "abandoned" }) });
    expect(await hook(body, sign(body), notPaid.f)).toEqual({ status: 200 });
    expect(await statusOf(order.id)).toBe("pending_payment");

    const paid = paystack({ verify: (r) => tx(r) });
    expect(await hook(body, sign(body), paid.f)).toEqual({ status: 200 });
    expect(await statusOf(order.id)).toBe("paid");
  });

  it("notes that Paystack reached Kgosi, only for a notice signed with the store's own key", async () => {
    await prisma.store.update({ where: { id: shop.id }, data: { paystackWebhookAt: null } });
    const ping = JSON.stringify({ event: "charge.dispute.create", data: {} });
    const ps = paystack({});
    expect(await hook(ping, sign(ping, PLATFORM_KEY), ps.f)).toEqual({ status: 401 });
    expect((await loadStore(shop.id)).paystackWebhookAt).toBeNull();
    expect(await hook(ping, sign(ping), ps.f)).toEqual({ status: 200 });
    expect((await loadStore(shop.id)).paystackWebhookAt).toBeInstanceOf(Date);
  });

  it("refuses a notice signed with another key, Kgosi's test key included, or not signed", async () => {
    const order = await newOrder();
    const ref = newAttemptReference(order.reference);
    await attemptFor(order.id, ref);
    const body = notice(ref);
    const ps = paystack({ verify: (r) => tx(r) });
    expect(await hook(body, sign(body, PLATFORM_KEY), ps.f)).toEqual({ status: 401 });
    expect(await hook(body, null, ps.f)).toEqual({ status: 401 });
    expect(await hook(body, sign(body + "x"), ps.f)).toEqual({ status: 401 });
    expect(ps.calls).toHaveLength(0);
    expect(await statusOf(order.id)).toBe("pending_payment");
  });

  it("answers an unknown store or one with no Paystack account like a bad signature", async () => {
    const ps = paystack({ verify: (r) => tx(r) });
    const body = notice("KG-ABCDEFGHJK-AAAA");
    expect(await hook(body, sign(body), ps.f, `nope-${SUFFIX}`)).toEqual({ status: 401 });
    expect(await hook(body, sign(body), ps.f, "")).toEqual({ status: 401 });
    expect(await hook(body, sign(body), ps.f, "x".repeat(41))).toEqual({ status: 401 });
    process.env.PAYSTACK_MODE = "off";
    try {
      expect(await hook(body, sign(body), ps.f)).toEqual({ status: 401 });
    } finally {
      process.env.PAYSTACK_MODE = "sandbox";
    }
  });

  it("won't let one store's link pay another store's order in another Paystack account", async () => {
    const other = await prisma.store.create({
      data: { slug: `ps-other-${SUFFIX}`, name: "Other", paymentProvider: "paystack", paystackSecretKey: encryptSecret(fakeKey("sk", "test", "otherstore")) },
    });
    storeIds.push(other.id);
    const order = await newOrder();
    const ref = newAttemptReference(order.reference);
    await attemptFor(order.id, ref);
    const body = notice(ref);
    const ps = paystack({ verify: (r) => tx(r) });
    // Signed with the other store's key, at its own link: valid for it, but not its order.
    expect(await hook(body, sign(body, fakeKey("sk", "test", "otherstore")), ps.f, other.slug)).toEqual({ status: 200 });
    expect(ps.calls).toHaveLength(0);
    expect(await statusOf(order.id)).toBe("pending_payment");
  });

  it("lets stores on Kgosi's own test account share one link", async () => {
    const a = await prisma.store.create({ data: { slug: `ps-demo-a-${SUFFIX}`, name: "Demo A", paymentProvider: "paystack", usePlatformSandbox: true } });
    const b = await prisma.store.create({ data: { slug: `ps-demo-b-${SUFFIX}`, name: "Demo B", paymentProvider: "paystack", usePlatformSandbox: true } });
    storeIds.push(a.id, b.id);
    const order = await newOrder(b.id);
    const ref = newAttemptReference(order.reference);
    await attemptFor(order.id, ref, new Date(), PLATFORM_KEY);
    const body = notice(ref);
    const ps = paystack({ verify: (r) => tx(r) });
    expect(await hook(body, sign(body, PLATFORM_KEY), ps.f, a.slug)).toEqual({ status: 200 });
    expect(await statusOf(order.id)).toBe("paid");
    // Kgosi's account never counts as the store's own webhook.
    expect((await loadStore(a.id)).paystackWebhookAt).toBeNull();
  });

  it("logs refunds and disputes for the owner to follow up, changing no order", async () => {
    const order = await newOrder(shop.id, "paystack", 35000, "paid");
    const ref = newAttemptReference(order.reference);
    await attemptFor(order.id, ref);
    const ps = paystack({});
    const refund = JSON.stringify({ event: "refund.processed", data: { transaction_reference: ref, status: "processed", amount: 35000, customer: { email: "x@example.test" } } });
    expect(await hook(refund, sign(refund), ps.f)).toEqual({ status: 200 });
    const dispute = JSON.stringify({ event: "charge.dispute.create", data: { transaction: { reference: ref }, status: "awaiting-merchant-feedback" } });
    expect(await hook(dispute, sign(dispute), ps.f)).toEqual({ status: 200 });
    expect(ps.calls).toHaveLength(0);
    expect(await statusOf(order.id)).toBe("paid");
    const events = await prisma.paymentEvent.findMany({ where: { refId: order.reference }, orderBy: { createdAt: "asc" } });
    expect(events.map((e) => e.reason)).toEqual(["paystack:follow_up:refund.processed", "paystack:follow_up:charge.dispute.create"]);
    // Paystack resends a notice: it's kept once.
    expect(await hook(refund, sign(refund), ps.f)).toEqual({ status: 200 });
    expect(await prisma.paymentEvent.count({ where: { refId: order.reference } })).toBe(2);
    expect(events[0].payload).toMatchObject({ event: "refund.processed", reference: ref, status: "processed", amount: 35000 });
    expect(JSON.stringify(events.map((e) => e.payload))).not.toContain("example.test");
  });

  it("ignores other events, other apps' payments and junk", async () => {
    const order = await newOrder();
    const ref = newAttemptReference(order.reference);
    await attemptFor(order.id, ref);
    const ps = paystack({ verify: (r) => tx(r) });
    const transfer = notice(ref, "transfer.success");
    expect(await hook(transfer, sign(transfer), ps.f)).toEqual({ status: 200 });
    expect(ps.calls).toHaveLength(0);
    expect(await statusOf(order.id)).toBe("pending_payment");
    expect(await prisma.paymentEvent.count({ where: { refId: order.reference } })).toBe(0);

    for (const body of [notice("T123456789"), JSON.stringify({ event: "charge.success" }), JSON.stringify({ event: "charge.success", data: { reference: 5 } })]) {
      expect(await hook(body, sign(body), ps.f)).toEqual({ status: 200 });
    }
    expect(await hook("{not json", sign("{not json"), ps.f)).toEqual({ status: 400 });
    expect(await hook("null", sign("null"), ps.f)).toEqual({ status: 400 });

    // A PayFast order's trip changes nothing.
    const pfOrder = await newOrder(shop.id, "payfast");
    const pfRef = newAttemptReference(pfOrder.reference);
    await attemptFor(pfOrder.id, pfRef);
    expect(await hook(notice(pfRef), sign(notice(pfRef)), ps.f)).toEqual({ status: 200 });
    expect(ps.calls).toHaveLength(0);
  });

  it("a PayFast notice can't pay a Paystack order", async () => {
    const order = await newOrder();
    const pairs: Array<[string, string]> = [
      ["m_payment_id", `o_${order.reference}`],
      ["payment_status", "COMPLETE"],
      ["amount_gross", "350.00"],
      ["merchant_id", "test-m-1"],
    ];
    const sig = createHash("md5").update(`${paramString(pairs)}&passphrase=${pfEncode("x")}`).digest("hex");
    const valid: PayfastFetcher = async () => ({ ok: true, text: async () => "VALID" });
    expect(await handleItn([...pairs, ["signature", sig]], { fetcher: valid })).toMatchObject({ valid: false, reason: "wrong_provider" });
    expect(await statusOf(order.id)).toBe("pending_payment");
  });
});

describe("the store's Kgosi webhook link", () => {
  const post = (body: string, headers: Record<string, string> = {}, slug = shop.slug) =>
    POST(new Request(`${BASE}/pay/paystack/${slug}`, { method: "POST", body, headers: { "content-type": "application/json", ...headers } }), {
      params: Promise.resolve({ store: slug }),
    });

  it("answers 200 for a handled notice, and 401 for a bad signature or an unknown store", async () => {
    const body = notice("KG-ABCDEFGHJK-AAAA", "transfer.success");
    expect((await post(body, { "x-paystack-signature": sign(body), "x-real-ip": "52.31.139.75" })).status).toBe(200);
    expect((await post(body, { "x-paystack-signature": "0".repeat(128), "x-real-ip": "52.31.139.75" })).status).toBe(401);
    expect((await post(body, {}, `nope-${SUFFIX}`)).status).toBe(401);
  });

  it("refuses bodies over the size cap and anything but POST", async () => {
    expect((await post("x".repeat(64 * 1024 + 1))).status).toBe(413);
    const res = GET();
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
  });

  it("answers 500 when our side fails, so Paystack sends the notice again, without logging it", async () => {
    await prisma.store.update({ where: { id: shop.id }, data: { paystackSecretKey: "v1:broken:value:x" } });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const body = notice("KG-ABCDEFGHJK-QQQQ");
      expect((await post(body, { "x-paystack-signature": sign(body) })).status).toBe(500);
      expect(log.mock.calls.flat().join(" ")).not.toContain("QQQQ");
    } finally {
      log.mockRestore();
      await prisma.store.update({ where: { id: shop.id }, data: { paystackSecretKey: encryptSecret(OWN_KEY) } });
    }
  });

  it("slows down senders that aren't Paystack, never Paystack itself", async () => {
    process.env.RATE_LIMIT = "on";
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 31; i++) statuses.push((await post("{}", { "x-real-ip": "203.0.113.9" })).status);
      expect(statuses.slice(0, 30).every((st) => st === 401)).toBe(true);
      expect(statuses[30]).toBe(429);
      for (let i = 0; i < 40; i++) expect((await post("{}", { "x-real-ip": "52.49.173.169" })).status).toBe(401);
    } finally {
      process.env.RATE_LIMIT = savedEnv.RATE_LIMIT;
      if (savedEnv.RATE_LIMIT === undefined) delete process.env.RATE_LIMIT;
    }
  });
});
