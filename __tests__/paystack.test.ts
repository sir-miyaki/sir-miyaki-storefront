// Paystack client: modes and keys, starting a payment, asking Paystack how a
// payment stands, notice signatures and Paystack's notice addresses. Every
// call to Paystack is answered by a stand-in; nothing leaves the machine.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import {
  accountIdOf,
  fromPaystack,
  initializeTransaction,
  isCheckoutUrl,
  isPaystackReference,
  keyFitsMode,
  paystackMode,
  platformPaystack,
  verifyTransaction,
  webhookSignatureOk,
  type Fetcher,
  type PaystackCreds,
} from "@/lib/paystack";
import { fakeKey } from "./support/fake-keys";

// Obviously fake keys in Paystack's format.
const TEST_KEY = fakeKey("sk", "test", "fake");
const LIVE_KEY = fakeKey("sk", "live", "fake");
const CREDS: PaystackCreds = { secretKey: TEST_KEY, mode: "sandbox" };

const saved = { mode: process.env.PAYSTACK_MODE, key: process.env.PAYSTACK_SECRET_KEY };
beforeEach(() => {
  delete process.env.PAYSTACK_MODE;
  delete process.env.PAYSTACK_SECRET_KEY;
});
afterEach(() => {
  process.env.PAYSTACK_MODE = saved.mode;
  process.env.PAYSTACK_SECRET_KEY = saved.key;
  if (saved.mode === undefined) delete process.env.PAYSTACK_MODE;
  if (saved.key === undefined) delete process.env.PAYSTACK_SECRET_KEY;
});

function answer(status: number, body: unknown): Fetcher & { calls: Array<[string, RequestInit]> } {
  const calls: Array<[string, RequestInit]> = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push([url, init]);
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  }) as Fetcher & { calls: Array<[string, RequestInit]> };
  f.calls = calls;
  return f;
}

const START = {
  creds: CREDS,
  email: "thandi@example.test",
  amountCents: 29000,
  reference: "KG-ABCDEFGHJK-WXYZ",
  callbackUrl: "https://shop.example.test/a-store/order/KG-ABCDEFGHJK",
};

describe("modes and keys", () => {
  it("is off unless sandbox or live is set", () => {
    expect(paystackMode()).toBe("off");
    process.env.PAYSTACK_MODE = " Sandbox ";
    expect(paystackMode()).toBe("sandbox");
    process.env.PAYSTACK_MODE = "live";
    expect(paystackMode()).toBe("live");
    process.env.PAYSTACK_MODE = "test";
    expect(paystackMode()).toBe("off");
  });

  it("only takes a test key in sandbox and a live key in live", () => {
    expect(keyFitsMode(TEST_KEY, "sandbox")).toBe(true);
    expect(keyFitsMode(LIVE_KEY, "sandbox")).toBe(false);
    expect(keyFitsMode(LIVE_KEY, "live")).toBe(true);
    expect(keyFitsMode(TEST_KEY, "live")).toBe(false);
    // Public keys, short keys and keys with other characters are refused.
    expect(keyFitsMode(fakeKey("pk", "test", "fake"), "sandbox")).toBe(false);
    expect(keyFitsMode("sk_test_short", "sandbox")).toBe(false);
    expect(keyFitsMode(fakeKey("sk", "test", "fake") + "\nX=1", "sandbox")).toBe(false);
  });

  it("uses Kgosi's own test key only in sandbox, and only a test key", () => {
    process.env.PAYSTACK_SECRET_KEY = TEST_KEY;
    expect(platformPaystack()).toBeNull();
    process.env.PAYSTACK_MODE = "sandbox";
    expect(platformPaystack()).toEqual({ secretKey: TEST_KEY, mode: "sandbox" });
    process.env.PAYSTACK_MODE = "live";
    expect(platformPaystack()).toBeNull();
    process.env.PAYSTACK_MODE = "sandbox";
    process.env.PAYSTACK_SECRET_KEY = LIVE_KEY;
    expect(platformPaystack()).toBeNull();
    process.env.PAYSTACK_SECRET_KEY = "";
    expect(platformPaystack()).toBeNull();
  });
});

describe("references and checkout addresses", () => {
  it("accepts Paystack's reference characters only", () => {
    expect(isPaystackReference("KG-ABCDEFGHJK-WXYZ")).toBe(true);
    expect(isPaystackReference("a.b=c-1")).toBe(true);
    expect(isPaystackReference("")).toBe(false);
    expect(isPaystackReference("KG ABC")).toBe(false);
    expect(isPaystackReference("../x")).toBe(false);
    expect(isPaystackReference("x".repeat(101))).toBe(false);
  });

  it("only sends shoppers to Paystack's own hosted checkout", () => {
    expect(isCheckoutUrl("https://checkout.paystack.com/0peioxfhpn")).toBe(true);
    expect(isCheckoutUrl("http://checkout.paystack.com/0peioxfhpn")).toBe(false);
    expect(isCheckoutUrl("https://checkout.paystack.com.evil.test/x")).toBe(false);
    expect(isCheckoutUrl("https://evil.test/checkout.paystack.com")).toBe(false);
    expect(isCheckoutUrl("https://user:pw@checkout.paystack.com/x")).toBe(false);
    expect(isCheckoutUrl("https://checkout.paystack.com:8443/x")).toBe(false);
    expect(isCheckoutUrl("javascript:alert(1)")).toBe(false);
    expect(isCheckoutUrl("not a url")).toBe(false);
  });
});

describe("starting a payment", () => {
  it("sends the amount in cents, in rand, with the store's key, and returns the checkout page", async () => {
    const f = answer(200, {
      status: true,
      data: { authorization_url: "https://checkout.paystack.com/abc123", access_code: "abc123", reference: START.reference },
    });
    expect(await initializeTransaction({ ...START, fetcher: f })).toEqual({
      ok: true,
      authorizationUrl: "https://checkout.paystack.com/abc123",
    });
    const [url, init] = f.calls[0];
    expect(url).toBe("https://api.paystack.co/transaction/initialize");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${TEST_KEY}`);
    expect(JSON.parse(String(init.body))).toEqual({
      email: START.email,
      amount: 29000,
      currency: "ZAR",
      reference: START.reference,
      callback_url: START.callbackUrl,
    });
  });

  it("accepts an answer that leaves the reference out", async () => {
    const f = answer(200, { status: true, data: { authorization_url: "https://checkout.paystack.com/abc" } });
    expect(await initializeTransaction({ ...START, fetcher: f })).toMatchObject({ ok: true });
  });

  it("refuses anything that isn't a clean answer pointing at Paystack's checkout", async () => {
    const cases: Array<[Fetcher, string]> = [
      [answer(400, { status: false, message: "Duplicate Transaction Reference" }), "http_400"],
      [answer(200, { status: false }), "bad_response"],
      [answer(200, null), "bad_response"],
      [answer(200, { status: true, data: [] }), "bad_response"],
      [answer(200, { status: true, data: { authorization_url: "https://evil.test/pay" } }), "bad_checkout_url"],
      [answer(200, { status: true, data: { authorization_url: 42 } }), "bad_checkout_url"],
      [
        answer(200, { status: true, data: { authorization_url: "https://checkout.paystack.com/x", reference: "OTHER" } }),
        "wrong_reference",
      ],
    ];
    for (const [fetcher, reason] of cases) {
      expect(await initializeTransaction({ ...START, fetcher })).toEqual({ ok: false, reason });
    }
  });

  it("copes with a network failure and with an answer that isn't JSON", async () => {
    const down: Fetcher = async () => {
      throw new Error("ECONNRESET");
    };
    expect(await initializeTransaction({ ...START, fetcher: down })).toEqual({ ok: false, reason: "network" });
    const html: Fetcher = async () => ({ ok: false, status: 502, json: async () => Promise.reject(new SyntaxError("<html>")) });
    expect(await initializeTransaction({ ...START, fetcher: html })).toEqual({ ok: false, reason: "http_502" });
  });

  it("never calls Paystack for a bad amount or reference", async () => {
    const f = answer(200, {});
    for (const amountCents of [0, -100, 1.5, Number.NaN, 2 ** 60]) {
      expect(await initializeTransaction({ ...START, amountCents, fetcher: f })).toEqual({ ok: false, reason: "bad_amount" });
    }
    expect(await initializeTransaction({ ...START, reference: "bad ref", fetcher: f })).toEqual({ ok: false, reason: "bad_reference" });
    expect(f.calls).toHaveLength(0);
  });
});

describe("asking how a payment stands", () => {
  const tx = { id: 4099260516, status: "success", reference: START.reference, amount: 29000, currency: "zar" };

  it("reads the status, amount, currency and Paystack's id, with the store's key", async () => {
    const f = answer(200, { status: true, data: tx });
    expect(await verifyTransaction({ creds: CREDS, reference: START.reference, fetcher: f })).toEqual({
      ok: true,
      transaction: { status: "success", reference: START.reference, amountCents: 29000, requestedCents: null, currency: "ZAR", id: "4099260516" },
    });
    const [url, init] = f.calls[0];
    expect(url).toBe(`https://api.paystack.co/transaction/verify/${START.reference}`);
    expect(init.method).toBe("GET");
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${TEST_KEY}`);
  });

  it("reads the amount asked for when Paystack reports it apart from the charge", async () => {
    const f = answer(200, { status: true, data: { ...tx, amount: 29525, requested_amount: 29000 } });
    const r = await verifyTransaction({ creds: CREDS, reference: START.reference, fetcher: f });
    expect(r.ok && [r.transaction.amountCents, r.transaction.requestedCents]).toEqual([29525, 29000]);
    const odd = answer(200, { status: true, data: { ...tx, requested_amount: "29000" } });
    const r2 = await verifyTransaction({ creds: CREDS, reference: START.reference, fetcher: odd });
    expect(r2.ok && r2.transaction.requestedCents).toBeNull();
  });

  it("names a Paystack account by a hash of its key, never the key", () => {
    const id = accountIdOf(TEST_KEY);
    expect(id).toMatch(/^[a-f0-9]{64}$/);
    expect(id).not.toContain(TEST_KEY);
    expect(accountIdOf(TEST_KEY)).toBe(id);
    expect(accountIdOf(LIVE_KEY)).not.toBe(id);
  });

  it("keeps a missing id as none", async () => {
    const f = answer(200, { status: true, data: { ...tx, id: undefined } });
    const r = await verifyTransaction({ creds: CREDS, reference: START.reference, fetcher: f });
    expect(r.ok && r.transaction.id).toBeNull();
  });

  it("refuses an answer it can't trust", async () => {
    const cases: Array<[Fetcher, string]> = [
      [answer(404, { status: false, message: "Transaction reference not found" }), "http_404"],
      [answer(200, { status: false }), "bad_response"],
      [answer(200, { status: true, data: { ...tx, amount: "29000" } }), "bad_response"],
      [answer(200, { status: true, data: { ...tx, amount: 290.5 } }), "bad_response"],
      [answer(200, { status: true, data: { ...tx, currency: undefined } }), "bad_response"],
      [answer(200, { status: true, data: { ...tx, status: 1 } }), "bad_response"],
      [answer(200, { status: true, data: { ...tx, reference: null } }), "bad_response"],
    ];
    for (const [fetcher, reason] of cases) {
      expect(await verifyTransaction({ creds: CREDS, reference: START.reference, fetcher })).toEqual({ ok: false, reason });
    }
    const down: Fetcher = async () => {
      throw new Error("timeout");
    };
    expect(await verifyTransaction({ creds: CREDS, reference: START.reference, fetcher: down })).toEqual({ ok: false, reason: "network" });
    const f = answer(200, {});
    expect(await verifyTransaction({ creds: CREDS, reference: "a/../b", fetcher: f })).toEqual({ ok: false, reason: "bad_reference" });
    expect(f.calls).toHaveLength(0);
  });
});

describe("notice signatures", () => {
  const body = JSON.stringify({ event: "charge.success", data: { reference: START.reference } });
  const sign = (b: string, key: string) => createHmac("sha512", key).update(b).digest("hex");

  it("accepts Paystack's HMAC-SHA512 of the raw body made with the store's key", () => {
    expect(webhookSignatureOk(body, sign(body, TEST_KEY), TEST_KEY)).toBe(true);
    expect(webhookSignatureOk(body, sign(body, TEST_KEY).toUpperCase(), TEST_KEY)).toBe(true);
  });

  it("refuses a signature made with another key, over another body, or malformed", () => {
    expect(webhookSignatureOk(body, sign(body, "sk_test_someone_else_000000"), TEST_KEY)).toBe(false);
    expect(webhookSignatureOk(body + " ", sign(body, TEST_KEY), TEST_KEY)).toBe(false);
    expect(webhookSignatureOk(body, null, TEST_KEY)).toBe(false);
    expect(webhookSignatureOk(body, "", TEST_KEY)).toBe(false);
    expect(webhookSignatureOk(body, "zz".repeat(64), TEST_KEY)).toBe(false);
    expect(webhookSignatureOk(body, sign(body, TEST_KEY).slice(0, 64), TEST_KEY)).toBe(false);
  });
});

describe("Paystack's notice addresses", () => {
  it("knows Paystack's three published addresses, with or without the IPv6 prefix", () => {
    expect(fromPaystack("52.31.139.75")).toBe(true);
    expect(fromPaystack("52.49.173.169")).toBe(true);
    expect(fromPaystack(" ::ffff:52.214.14.220 ")).toBe(true);
    expect(fromPaystack("52.31.139.76")).toBe(false);
    expect(fromPaystack("unknown")).toBe(false);
  });
});

