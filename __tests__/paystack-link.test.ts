// An owner linking Paystack (the steps behind the approved PS-* Payments
// screens): the keys are checked before anything is saved, the secret key is
// stored encrypted and never shown again, the owner gets their own Kgosi
// webhook link, and switching between PayFast and Paystack keeps both saved.
// Paystack is answered by a stand-in; nothing leaves the machine.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { accountIdOf, checkKeys, type Fetcher } from "@/lib/paystack";
import { linkPaystack, paystackView, paystackWebhookUrl, switchProvider } from "@/lib/dashboard/paystack";
import { slugProblem } from "@/lib/routes";
import { fakeKey } from "./support/fake-keys";

const SUFFIX = randomBytes(4).toString("hex");
const ENV_KEYS = ["PAYSTACK_MODE", "BETTER_AUTH_URL"] as const;
const savedEnv: Record<string, string | undefined> = {};
const storeIds: string[] = [];
const BASE = "https://shop.example.test";
const PK = fakeKey("pk", "test", "linkstore");
const SK = fakeKey("sk", "test", "linkstore");

function balance(status: number, body: unknown = { status: true, data: [{ currency: "ZAR", balance: 0 }] }) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const f: Fetcher = async (url, init) => {
    calls.push({ url, init });
    return { ok: status < 300, status, json: async () => body };
  };
  return { f, calls };
}

let storeId: string;
const load = () => prisma.store.findUniqueOrThrow({ where: { id: storeId } });

beforeAll(async () => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  process.env.PAYSTACK_MODE = "sandbox";
  process.env.BETTER_AUTH_URL = BASE;
  const s = await prisma.store.create({ data: { slug: `ps-link-${SUFFIX}`, name: "Link shop", payfastMerchantId: "test-m-2", payfastMerchantKey: "test-k-2" } });
  storeId = s.id;
  storeIds.push(s.id);
});

afterEach(() => {
  process.env.PAYSTACK_MODE = "sandbox";
});

afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

describe("checking an owner's keys", () => {
  it("accepts a matching test pair that Paystack accepts, asking only for the balance", async () => {
    const b = balance(200);
    expect(await checkKeys({ publicKey: PK, secretKey: SK, mode: "sandbox", fetcher: b.f })).toEqual({ ok: true, mode: "sandbox" });
    expect(b.calls).toHaveLength(1);
    expect(b.calls[0].url).toBe("https://api.paystack.co/balance");
    expect(b.calls[0].init.method).toBe("GET");
    expect((b.calls[0].init.headers as Record<string, string>).authorization).toBe(`Bearer ${SK}`);
  });

  it("says what's wrong, without calling Paystack for keys that can't be right", async () => {
    const b = balance(200);
    const cases: Array<[string, string, string]> = [
      ["", SK, "bad_public_key"],
      [SK, SK, "bad_public_key"],
      [PK, "", "bad_secret_key"],
      [PK, PK, "bad_secret_key"],
      [fakeKey("pk", "live", "linkstore"), SK, "mixed_modes"],
      [fakeKey("pk", "live", "linkstore"), fakeKey("sk", "live", "linkstore"), "wrong_mode"],
    ];
    for (const [publicKey, secretKey, reason] of cases) {
      expect(await checkKeys({ publicKey, secretKey, mode: "sandbox", fetcher: b.f })).toEqual({ ok: false, reason });
    }
    expect(b.calls).toHaveLength(0);
    // In live mode a test pair is the wrong mode.
    expect(await checkKeys({ publicKey: PK, secretKey: SK, mode: "live", fetcher: b.f })).toEqual({ ok: false, reason: "wrong_mode" });
  });

  it("tells a refused key from Paystack being unavailable", async () => {
    expect(await checkKeys({ publicKey: PK, secretKey: SK, mode: "sandbox", fetcher: balance(401, { status: false }).f })).toEqual({ ok: false, reason: "rejected" });
    expect(await checkKeys({ publicKey: PK, secretKey: SK, mode: "sandbox", fetcher: balance(403, { status: false }).f })).toEqual({ ok: false, reason: "rejected" });
    expect(await checkKeys({ publicKey: PK, secretKey: SK, mode: "sandbox", fetcher: balance(503, null).f })).toEqual({ ok: false, reason: "unavailable" });
    expect(await checkKeys({ publicKey: PK, secretKey: SK, mode: "sandbox", fetcher: balance(200, { status: false }).f })).toEqual({ ok: false, reason: "unavailable" });
    const down: Fetcher = async () => {
      throw new Error("timeout");
    };
    expect(await checkKeys({ publicKey: PK, secretKey: SK, mode: "sandbox", fetcher: down })).toEqual({ ok: false, reason: "unavailable" });
  });
});

describe("linking Paystack", () => {
  it("gives each store its own Kgosi webhook link, and keeps the pay address from ever being a store", () => {
    expect(paystackWebhookUrl("kgosi-demo-streetwear")).toBe(`${BASE}/pay/paystack/kgosi-demo-streetwear`);
    expect(slugProblem("pay")).toBe("That address is taken by a Kgosi page. Try another.");
  });

  it("saves nothing when a check fails", async () => {
    expect(await linkPaystack(storeId, { publicKey: PK, secretKey: SK }, { fetcher: balance(401, { status: false }).f })).toEqual({ ok: false, reason: "rejected" });
    process.env.PAYSTACK_MODE = "off";
    expect(await linkPaystack(storeId, { publicKey: PK, secretKey: SK }, { fetcher: balance(200).f })).toEqual({ ok: false, reason: "off" });
    const s = await load();
    expect(s).toMatchObject({ paystackPublicKey: null, paystackSecretKey: null, paystackLinkedAt: null, paymentProvider: "payfast" });
    expect(paystackView(s)).toMatchObject({ linked: false, mode: null, provider: "payfast", webhookReached: false });
  });

  it("saves the keys (the secret one encrypted), moves checkout to Paystack and never shows the secret key", async () => {
    const now = new Date("2026-12-23T08:00:00Z");
    await prisma.store.update({ where: { id: storeId }, data: { paystackWebhookAt: new Date() } });
    expect(await linkPaystack(storeId, { publicKey: ` ${PK} `, secretKey: ` ${SK}\n` }, { fetcher: balance(200).f, now })).toEqual({ ok: true });
    const s = await load();
    expect(s.paystackPublicKey).toBe(PK);
    expect(s.paystackSecretKey).not.toContain(SK);
    expect(decryptSecret(s.paystackSecretKey)).toBe(SK);
    expect(s).toMatchObject({ paystackLinkedAt: now, paystackWebhookAt: null, paymentProvider: "paystack" });
    const view = paystackView(s);
    expect(view).toEqual({
      linked: true,
      publicKey: PK,
      mode: "test",
      linkedAt: now,
      webhookReached: false,
      webhookUrl: `${BASE}/pay/paystack/${s.slug}`,
      provider: "paystack",
    });
    expect(JSON.stringify(view)).not.toContain("sk_");
    expect(paystackView({ ...s, paystackPublicKey: fakeKey("pk", "live", "linkstore"), paystackWebhookAt: now }).mode).toBe("live");
  });
});

describe("linking another Paystack account", () => {
  it("waits while an order is still waiting on a trip from the old account, then links", async () => {
    const other = fakeKey("sk", "test", "otheraccount");
    const reference = `KG-${randomBytes(5).toString("hex").toUpperCase().replace(/[^23456789A-HJKMNP-Z]/g, "2").slice(0, 10)}`;
    const order = await prisma.storeOrder.create({
      data: { reference, storeId, paymentProvider: "paystack", email: "t@example.test", name: "T", subtotalCents: 100, totalCents: 100 },
    });
    await prisma.paystackAttempt.create({
      data: { reference: `${reference}-AAAA`, orderId: order.id, authorizationUrl: "https://checkout.paystack.com/x", accountId: accountIdOf(SK) },
    });
    const pk = fakeKey("pk", "test", "otheraccount");
    expect(await linkPaystack(storeId, { publicKey: pk, secretKey: other }, { fetcher: balance(200).f })).toEqual({ ok: false, reason: "open_payments" });
    expect(decryptSecret((await load()).paystackSecretKey)).toBe(SK);
    // The same account again is fine while the order waits.
    expect(await linkPaystack(storeId, { publicKey: PK, secretKey: SK }, { fetcher: balance(200).f })).toEqual({ ok: true });
    // Once the order stops waiting, the other account can be linked.
    await prisma.storeOrder.update({ where: { id: order.id }, data: { status: "cancelled" } });
    expect(await linkPaystack(storeId, { publicKey: pk, secretKey: other }, { fetcher: balance(200).f })).toEqual({ ok: true });
    expect(decryptSecret((await load()).paystackSecretKey)).toBe(other);
    await linkPaystack(storeId, { publicKey: PK, secretKey: SK }, { fetcher: balance(200).f });
  });
});

describe("a new key for the same Paystack account", () => {
  it("moves waiting trips to the new key when Paystack knows them, and ignores old trips from another account", async () => {
    const rotated = fakeKey("sk", "test", "rotatedkey1");
    const reference = "KG-RTRTRTRTRT";
    const order = await prisma.storeOrder.create({
      data: { reference, storeId, paymentProvider: "paystack", email: "t@example.test", name: "T", subtotalCents: 100, totalCents: 100 },
    });
    await prisma.paystackAttempt.create({
      data: { reference: `${reference}-AAAA`, orderId: order.id, authorizationUrl: "https://checkout.paystack.com/x", accountId: accountIdOf(SK) },
    });
    // Paystack answers the balance check, and knows the waiting trip.
    const sameAccount: Fetcher = async (url) => ({
      ok: true,
      status: 200,
      json: async () =>
        url.includes("/transaction/verify/")
          ? { status: true, data: { id: 1, status: "abandoned", reference: `${reference}-AAAA`, amount: 100, currency: "ZAR" } }
          : { status: true, data: [] },
    });
    expect(await linkPaystack(storeId, { publicKey: PK, secretKey: rotated }, { fetcher: sameAccount })).toEqual({ ok: true });
    expect((await prisma.paystackAttempt.findFirstOrThrow({ where: { orderId: order.id } })).accountId).toBe(accountIdOf(rotated));

    // Trips from two earlier accounts: only the account Paystack knows moves over.
    const order2 = await prisma.storeOrder.create({
      data: { reference: "KG-RTRTRTRTR2", storeId, paymentProvider: "paystack", email: "t@example.test", name: "T", subtotalCents: 100, totalCents: 100 },
    });
    const older = accountIdOf(fakeKey("sk", "test", "thirdaccnt1"));
    await prisma.paystackAttempt.create({
      data: { reference: "KG-RTRTRTRTR2-BBBB", orderId: order2.id, authorizationUrl: "https://checkout.paystack.com/x", accountId: older, createdAt: new Date(Date.now() - 25 * 3600_000) },
    });
    await prisma.paystackAttempt.updateMany({ where: { orderId: order.id }, data: { accountId: accountIdOf(SK) } });
    const knowsOnlyA: Fetcher = async (url) => ({
      ok: !url.includes("BBBB"),
      status: url.includes("BBBB") ? 404 : 200,
      json: async () =>
        url.includes("/transaction/verify/")
          ? url.includes("BBBB")
            ? { status: false }
            : { status: true, data: { id: 1, status: "abandoned", reference: `${reference}-AAAA`, amount: 100, currency: "ZAR" } }
          : { status: true, data: [] },
    });
    expect(await linkPaystack(storeId, { publicKey: PK, secretKey: rotated }, { fetcher: knowsOnlyA })).toEqual({ ok: true });
    expect((await prisma.paystackAttempt.findFirstOrThrow({ where: { orderId: order.id } })).accountId).toBe(accountIdOf(rotated));
    expect((await prisma.paystackAttempt.findFirstOrThrow({ where: { orderId: order2.id } })).accountId).toBe(older);
    await prisma.storeOrder.update({ where: { id: order2.id }, data: { status: "cancelled" } });

    // A trip from another account that is over a day old no longer blocks linking.
    await prisma.paystackAttempt.updateMany({ where: { orderId: order.id }, data: { accountId: accountIdOf(fakeKey("sk", "test", "longgone11")), createdAt: new Date(Date.now() - 25 * 3600_000) } });
    expect(await linkPaystack(storeId, { publicKey: PK, secretKey: SK }, { fetcher: balance(200).f })).toEqual({ ok: true });
    await prisma.storeOrder.update({ where: { id: order.id }, data: { status: "cancelled" } });
  });
});

describe("switching between PayFast and Paystack", () => {
  it("switches both ways, keeping the other company's details saved", async () => {
    expect(await switchProvider(await load(), "payfast")).toEqual({ ok: true });
    let s = await load();
    expect(s.paymentProvider).toBe("payfast");
    expect(s.paystackSecretKey).not.toBeNull();
    expect(await switchProvider(s, "paystack")).toEqual({ ok: true });
    s = await load();
    expect(s.paymentProvider).toBe("paystack");
    expect(s.payfastMerchantId).toBe("test-m-2");
  });

  it("asks for linking first when the other company isn't linked", async () => {
    const bare = await prisma.store.create({ data: { slug: `ps-bare-${SUFFIX}`, name: "Bare" } });
    storeIds.push(bare.id);
    expect(await switchProvider(bare, "paystack")).toEqual({ ok: false, reason: "needs_linking" });
    expect(await switchProvider({ ...bare, paymentProvider: "paystack" }, "payfast")).toEqual({ ok: false, reason: "needs_linking" });
    expect((await prisma.store.findUniqueOrThrow({ where: { id: bare.id } })).paymentProvider).toBe("payfast");
  });
});
