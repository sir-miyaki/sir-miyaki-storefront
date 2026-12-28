// Build plan step 4: Settings, Payments with PayFast (FC-start, FC-form,
// FC-checking, FC-linked, FC-error-pass, FC-linked-switch, FC-switch,
// FC-switch-linked) against the test database, with PayFast's ping mocked.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", async (orig) => {
  const real = await orig<typeof import("@/lib/kgosi-auth")>();
  return { auth: { ...real.auth, api: { ...real.auth.api, getSession: vi.fn(async () => session.current) } } };
});
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/dashboard",
}));

import { prisma } from "@/lib/db";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { fakeKey } from "./support/fake-keys";
import PaymentsPage from "@/app/dashboard/[slug]/settings/payments/page";
import { linkPayfastAction, linkPaystackAction, switchToPayfastAction, switchToPaystackAction } from "@/app/dashboard/actions";
import { payfastProblemText } from "@/lib/dashboard/payments-tab";
import { apiHeaders, apiSignature, pingPayfast, PING_URL } from "@/lib/payfast";
import { createHash } from "node:crypto";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const userIds: string[] = [];
const storeIds: string[] = [];

async function makeUser(tag: string) {
  const id = `pf-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" };
}
async function makeStore(owner: string, data: Record<string, unknown> = {}) {
  const slug = `pf-${SUFFIX}-${storeIds.length}`;
  const store = await prisma.store.create({
    data: {
      slug,
      name: "Kgosi demo: Streetwear",
      ...data,
      members: { create: { userId: owner, role: "owner" } },
      subscription: { create: { plan: "middle", status: "trialing", amountCents: 103500, trialEndsAt: new Date(Date.now() + 14 * 86_400_000), cardAddedAt: new Date() } },
    },
  });
  storeIds.push(store.id);
  return store;
}
const signIn = (u: { id: string; email: string; name: string; role: string } | null) => {
  session.current = u ? { user: u } : null;
};
const html = async (el: Promise<unknown>) => renderToStaticMarkup((await el) as ReactElement);
const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
const outcome = async (fn: () => Promise<unknown>) => {
  try {
    return await fn();
  } catch (e) {
    return (e as Error).message;
  }
};
const page = (slug: string, step?: string, linked?: string) =>
  PaymentsPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({ ...(step ? { step } : {}), ...(linked ? { linked } : {}) }) });
const form = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
/** Paystack's balance check: answers with this status. */

const saved = { mode: process.env.PAYSTACK_MODE, url: process.env.BETTER_AUTH_URL, pf: process.env.PAYFAST_MODE, rl: process.env.RATE_LIMIT };
beforeEach(() => {
  process.env.PAYSTACK_MODE = "sandbox";
  process.env.PAYFAST_MODE = "sandbox";
  delete process.env.RATE_LIMIT;
  process.env.BETTER_AUTH_URL = "https://kgosi.shop";
  signIn(null);
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => {
  for (const [k, v] of [["PAYSTACK_MODE", saved.mode], ["BETTER_AUTH_URL", saved.url], ["PAYFAST_MODE", saved.pf], ["RATE_LIMIT", saved.rl]] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

const MID = "10012345";
const MKEY = "abc123key";
const PASS = "a test passphrase";
type Call = [string, RequestInit];
const calls = () => (fetch as unknown as { mock: { calls: Call[] } }).mock.calls;
/** PayFast's ping: answers with this status and body. */
const payfastAnswers = (status: number, body = "") => vi.stubGlobal("fetch", vi.fn(async () => ({ status, text: async () => body })));
const empty = { merchantId: "", merchantKey: "" };
const details = (extra: Record<string, string> = {}) => form({ merchantId: MID, merchantKey: MKEY, passphrase: PASS, ...extra });

describe("PayFast's API ping", () => {
  it("signs the sorted, encoded headers with the passphrase, as PayFast's docs say", () => {
    const now = new Date("2026-12-28T10:00:00.123Z");
    const h = apiHeaders(MID, PASS, now);
    expect(h).toMatchObject({ "merchant-id": MID, version: "v1", timestamp: "2026-12-28T10:00:00+00:00" });
    // merchant-id, passphrase, timestamp, version: alphabetical, PHP urlencode.
    const base = `merchant-id=${MID}&passphrase=a+test+passphrase&timestamp=2026-12-28T10%3A00%3A00%2B00%3A00&version=v1`;
    expect(h.signature).toBe(createHash("md5").update(base).digest("hex"));
    expect(h.signature).toMatch(/^[0-9a-f]{32}$/);
    expect(apiSignature({ "merchant-id": MID, version: "v1", timestamp: h.timestamp }, PASS)).toBe(h.signature);
  });

  it("encodes +, & and ~ in the passphrase as PHP's urlencode does", () => {
    const now = new Date("2026-12-28T10:00:00Z");
    const odd = "a+b&c~d e";
    const h = apiHeaders(MID, odd, now);
    const base = `merchant-id=${MID}&passphrase=a%2Bb%26c%7Ed+e&timestamp=2026-12-28T10%3A00%3A00%2B00%3A00&version=v1`;
    expect(h.signature).toBe(createHash("md5").update(base).digest("hex"));
  });

  it("refuses a merchant ID with a line break or over 20 digits before it goes in a header", async () => {
    payfastAnswers(200);
    for (const merchantId of ["10012345\r\nx-evil: 1", "1".repeat(21)]) {
      expect(await pingPayfast({ merchantId, passphrase: PASS, mode: "sandbox" })).toEqual({ ok: false, reason: "unknown_merchant" });
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("logs only a short code for an answer it doesn't know, never PayFast's body or the passphrase", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
    try {
      const ping = () => pingPayfast({ merchantId: MID, passphrase: PASS, mode: "sandbox" });
      payfastAnswers(401, `secret-body-text ${PASS}`);
      expect(await ping()).toEqual({ ok: false, reason: "unavailable" });
      payfastAnswers(400, `secret-body-text ${PASS}`);
      expect(await ping()).toEqual({ ok: false, reason: "unavailable" });
      payfastAnswers(401, "Merchant authorisation failed");
      await ping();
      const logged = spies.flatMap((s) => s.mock.calls).map((c) => JSON.stringify(c)).join("\n");
      expect(logged).toContain("ping_401_unrecognised");
      expect(logged).toContain("ping_400");
      expect(logged).not.toContain("secret-body-text");
      expect(logged).not.toContain(PASS);
    } finally {
      for (const s of spies) s.mockRestore();
    }
  });

  it("calls the fixed host, with ?testing=true in sandbox, a time limit and no redirects", async () => {
    payfastAnswers(200, '"API V1"');
    expect(await pingPayfast({ merchantId: MID, passphrase: PASS, mode: "sandbox" })).toEqual({ ok: true });
    expect(await pingPayfast({ merchantId: MID, passphrase: PASS, mode: "live" })).toEqual({ ok: true });
    const [[sandboxUrl, init], [liveUrl]] = calls();
    expect(sandboxUrl).toBe(`${PING_URL}?testing=true`);
    expect(liveUrl).toBe("https://api.payfast.co.za/ping");
    expect(init.method).toBe("GET");
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const headers = init.headers as Record<string, string>;
    expect(headers["merchant-id"]).toBe(MID);
    expect(headers.signature).toBe(apiSignature({ "merchant-id": MID, version: "v1", timestamp: headers.timestamp }, PASS));
    // The passphrase itself is never sent.
    expect(JSON.stringify(init)).not.toContain(PASS);
  });

  it("reads PayFast's answers", async () => {
    const ping = () => pingPayfast({ merchantId: MID, passphrase: PASS, mode: "sandbox" });
    payfastAnswers(401, '{"code":401,"status":"failed","data":{"response":"Merchant not found","message":false}}');
    expect(await ping()).toEqual({ ok: false, reason: "unknown_merchant" });
    payfastAnswers(401, '{"code":401,"status":"failed","data":{"response":"Merchant authorisation failed","message":false}}');
    expect(await ping()).toEqual({ ok: false, reason: "bad_passphrase" });
    payfastAnswers(401, "Request origin could not be verified");
    expect(await ping()).toEqual({ ok: false, reason: "unavailable" });
    for (const status of [400, 429, 500]) {
      payfastAnswers(status);
      expect(await ping()).toEqual({ ok: false, reason: "unavailable" });
    }
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("network down"))));
    expect(await ping()).toEqual({ ok: false, reason: "unavailable" });
  });
});

describe("the words for a PayFast check that didn't pass", () => {
  it("each approved line, under its field, with the drawn banner", () => {
    expect(payfastProblemText("bad_passphrase")).toEqual({
      title: "PayFast didn’t accept these details",
      text: "Check the passphrase you set on PayFast and type it again. Nothing was saved.",
      field: { name: "passphrase", text: "PayFast says this merchant ID and passphrase don’t match." },
    });
    expect(payfastProblemText("bad_merchant_id").field).toEqual({ name: "merchantId", text: "A merchant ID is 8 digits or more." });
    expect(payfastProblemText("unknown_merchant").field).toEqual({ name: "merchantId", text: "PayFast doesn’t know this merchant ID. Copy it from PayFast again." });
    expect(payfastProblemText("missing_key").field).toEqual({ name: "merchantKey", text: "Paste your merchant key from PayFast." });
    expect(payfastProblemText("unavailable")).toEqual({ title: "Kgosi couldn’t reach PayFast just now", text: "Nothing was saved. Try again in a minute." });
  });
});

describe("the PayFast screens", () => {
  it("FC-start: word for word, and the sign-up page opens in a new tab", async () => {
    const u = await makeUser("start");
    const store = await makeStore(u.id);
    signIn(u);
    const markup = await html(page(store.slug, "payfast"));
    expect(text(markup)).toContain(
      "warning PayFast is not linked Shoppers can browse your store but can’t pay yet. Link your PayFast account Shoppers pay on PayFast’s page and the money goes straight to you. Kgosi takes nothing from your sales. Sign in to PayFast and open Settings, then Integration. Copy your merchant ID, merchant key and passphrase. Paste them here and check them. Start linking I don’t have PayFast yet",
    );
    expect(markup).toContain(`href="/dashboard/${store.slug}/settings/payments?step=payfast-details"`);
    expect(markup).toContain('href="https://payfast.io/" target="_blank" rel="noopener noreferrer"');
    // PS-choose's "Link PayFast" opens it.
    expect(await html(page(store.slug))).toContain(`href="/dashboard/${store.slug}/settings/payments?step=payfast"`);
  });

  it("FC-form: the three fields, the passphrase never filled in", async () => {
    const u = await makeUser("form");
    const store = await makeStore(u.id, { payfastMerchantId: MID, payfastMerchantKey: MKEY, payfastPassphrase: "sealed-value" });
    signIn(u);
    const markup = await html(page(store.slug, "payfast-details"));
    expect(text(markup)).toContain(
      "Your PayFast details Find these on PayFast under Settings, then Integration. Keep them private. Merchant ID Merchant key PayFast only checks this key when a shopper pays, so copy it exactly. Passphrase The passphrase you set on PayFast. Kgosi stores it encrypted. Check and link Cancel",
    );
    expect(markup).toContain(`value="${MID}"`);
    expect(markup).not.toContain("sealed-value");
    expect(markup).toMatch(/<input type="password"[^>]*name="passphrase"\/>/);
  });

  it("FC-linked: the merchant ID, the date, the switch, and the note once just linked", async () => {
    const u = await makeUser("linked");
    const store = await makeStore(u.id, { payfastMerchantId: MID, payfastMerchantKey: MKEY, payfastLinkedAt: new Date("2026-12-17T08:00:00Z") });
    signIn(u);
    const markup = await html(page(store.slug));
    const t = text(markup);
    expect(t).toContain(
      "PayFast Merchant ID 10012345 Linked on 17 December 2026 Back to overview Change details Switch to Paystack",
    );
    // Approved 28 Dec: the "PayFast is linked" note shows only right after linking.
    expect(t).not.toContain("PayFast is linked");
    // No test payment row (approved 28 Dec), and no note unless just linked.
    expect(t).not.toContain("Test payment");
    expect(t).not.toContain("PayFast linked check");
    expect(markup).toContain(`href="/dashboard/${store.slug}/settings/payments?step=switch"`);
    expect(markup).toContain(`href="/dashboard/${store.slug}/settings/payments?step=payfast-details"`);
    const just = text(await html(page(store.slug, undefined, "payfast")));
    expect(just).toContain(
      "check_circle PayFast is linked Shoppers can now pay you by card on PayFast’s page. You keep all of it. PayFast Merchant ID 10012345",
    );
    expect(just).toContain("check_circle PayFast linked");
    // Linked before the date was kept: no empty "Linked on" row.
    const older = await makeStore(u.id, { payfastMerchantId: MID, payfastMerchantKey: MKEY });
    const o = text(await html(page(older.slug)));
    expect(o).toContain("Merchant ID 10012345 Back to overview");
    expect(o).not.toContain("Linked on");
  });

  it("FC-switch, and FC-switch-linked once Paystack is linked", async () => {
    const u = await makeUser("fcsw");
    const only = await makeStore(u.id, { payfastMerchantId: MID, payfastMerchantKey: MKEY });
    const both = await makeStore(u.id, { payfastMerchantId: MID, payfastMerchantKey: MKEY, paystackPublicKey: fakeKey("pk", "test", "pubkey"), paystackSecretKey: "sealed", paystackLinkedAt: new Date() });
    signIn(u);
    const rest =
      "From now on, shoppers pay on Paystack’s page. Orders already paid with PayFast stay as they are, and their refunds still go through PayFast. Your PayFast details stay saved, so you can switch back. Switch to Paystack Keep PayFast";
    const a = await html(page(only.slug, "switch"));
    expect(text(a)).toContain(`Switch shoppers to Paystack? Paystack needs to be linked first. Switching takes you to its linking steps. ${rest}`);
    expect(a).toContain(`href="/dashboard/${only.slug}/settings/payments"`);
    expect(text(await html(page(both.slug, "switch")))).toContain(`Switch shoppers to Paystack? Paystack is already linked, so shoppers pay there as soon as you switch. ${rest}`);
  });
});

describe("linking PayFast", () => {
  it("checks with PayFast, seals the passphrase and moves shoppers to PayFast", async () => {
    const u = await makeUser("link");
    const store = await makeStore(u.id, { paymentProvider: "paystack" });
    signIn(u);
    payfastAnswers(200, '"API V1"');
    expect(await outcome(() => linkPayfastAction(store.slug, empty, details({ merchantId: ` ${MID} ` })))).toBe(
      `REDIRECT /dashboard/${store.slug}/settings/payments?linked=payfast`,
    );
    expect(calls()[0][0]).toBe("https://api.payfast.co.za/ping?testing=true");
    const after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect([after.paymentProvider, after.payfastMerchantId, after.payfastMerchantKey]).toEqual(["payfast", MID, MKEY]);
    expect(after.payfastPassphrase).not.toContain(PASS);
    expect(decryptSecret(after.payfastPassphrase)).toBe(PASS);
    expect(after.payfastLinkedAt).toBeInstanceOf(Date);
    // EM-payfast-linked, to the owner, with no key or passphrase in it.
    const mails = await prisma.emailOutbox.findMany({ where: { storeId: store.id, kind: "payfast_linked" } });
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe(u.email);
    expect(mails[0].body).toContain("PayFast is linked, Amahle.");
    expect(mails[0].body).toMatch(new RegExp(`PayFast merchant ID\n${MID}, linked on \\d+ \\w+ \\d{4} at \\d\\d:\\d\\d`));
    expect(mails[0].body + mails[0].html).not.toContain(PASS);
    expect(mails[0].body + mails[0].html).not.toContain(MKEY);
  });

  it("keeps a store on its linked Paystack: saves the details and opens the switch screen", async () => {
    const u = await makeUser("onps");
    const store = await makeStore(u.id, { paymentProvider: "paystack", paystackPublicKey: fakeKey("pk", "test", "onps"), paystackSecretKey: encryptSecret(fakeKey("sk", "test", "onps")), paystackLinkedAt: new Date() });
    signIn(u);
    payfastAnswers(200, '"API V1"');
    expect(await outcome(() => linkPayfastAction(store.slug, empty, details()))).toBe(`REDIRECT /dashboard/${store.slug}/settings/payments?step=switch`);
    const after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect([after.paymentProvider, after.payfastMerchantId, after.payfastMerchantKey]).toEqual(["paystack", MID, MKEY]);
    // The drawn PS-switch-linked screen asks before shoppers move.
    expect(text(await html(page(store.slug, "switch")))).toContain("Switch shoppers to PayFast? PayFast is already linked");
    // Shoppers still pay with Paystack, so EM-payfast-linked waits.
    const linked = () => prisma.emailOutbox.findMany({ where: { storeId: store.id, kind: "payfast_linked" } });
    expect(await linked()).toHaveLength(0);
    // "Switch to PayFast": now shoppers pay with PayFast, and it goes once.
    expect(await outcome(() => switchToPayfastAction(store.slug))).toBe(`REDIRECT /dashboard/${store.slug}/settings/payments`);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).paymentProvider).toBe("payfast");
    const mails = await linked();
    expect(mails).toHaveLength(1);
    expect(mails[0].body).toMatch(new RegExp(`PayFast merchant ID\n${MID}, linked on`));
  });

  it("never logs the passphrase while linking", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
    try {
      const u = await makeUser("nolog");
      const store = await makeStore(u.id);
      signIn(u);
      for (const [status, body] of [[200, ""], [401, "Merchant authorisation failed"], [401, "odd"], [400, ""], [500, ""]] as const) {
        payfastAnswers(status, body);
        await outcome(() => linkPayfastAction(store.slug, empty, details()));
      }
      vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error(`boom ${PASS}`))));
      await outcome(() => linkPayfastAction(store.slug, empty, details()));
      expect(spies.flatMap((s) => s.mock.calls).map((c) => JSON.stringify(c)).join("\n")).not.toContain(PASS);
    } finally {
      for (const s of spies) s.mockRestore();
    }
  });

  it("saves nothing when a check fails, and never gives the passphrase back", async () => {
    const u = await makeUser("fail");
    const store = await makeStore(u.id);
    signIn(u);
    const tryWith = (f: FormData) => linkPayfastAction(store.slug, empty, f);
    payfastAnswers(401, "Merchant authorisation failed");
    const wrong = await tryWith(details());
    expect(wrong).toEqual({ merchantId: MID, merchantKey: MKEY, problem: "bad_passphrase" });
    expect(JSON.stringify(wrong)).not.toContain(PASS);
    payfastAnswers(401, "Merchant not found");
    expect((await tryWith(details())).problem).toBe("unknown_merchant");
    payfastAnswers(429);
    expect((await tryWith(details())).problem).toBe("unavailable");
    // Checked here before PayFast is asked.
    payfastAnswers(200);
    expect((await tryWith(details({ merchantId: "1234567" }))).problem).toBe("bad_merchant_id");
    expect((await tryWith(details({ merchantId: "1001234x" }))).problem).toBe("bad_merchant_id");
    expect((await tryWith(details({ merchantId: "10012345\r\nx-evil: 1" }))).problem).toBe("bad_merchant_id");
    expect((await tryWith(details({ merchantId: "1".repeat(21) }))).problem).toBe("bad_merchant_id");
    expect((await tryWith(details({ merchantKey: "" }))).problem).toBe("missing_key");
    expect((await tryWith(details({ merchantKey: "has space" }))).problem).toBe("missing_key");
    expect((await tryWith(details({ passphrase: "  " }))).problem).toBe("bad_passphrase");
    expect((await tryWith(details({ passphrase: "two\nlines" }))).problem).toBe("bad_passphrase");
    expect((await tryWith(form({}))).problem).toBe("bad_merchant_id");
    expect(fetch).not.toHaveBeenCalled();
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id } })).toBe(0);
    process.env.PAYFAST_MODE = "off";
    expect((await tryWith(details())).problem).toBe("unavailable");
    const after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect([after.payfastMerchantId, after.payfastMerchantKey, after.payfastPassphrase, after.payfastLinkedAt]).toEqual([null, null, null, null]);
  });

  it("lets one person check 10 times in 15 minutes", async () => {
    process.env.RATE_LIMIT = "on";
    const u = await makeUser("rl");
    const store = await makeStore(u.id);
    signIn(u);
    payfastAnswers(401, "Merchant authorisation failed");
    for (let i = 0; i < 10; i += 1) expect((await linkPayfastAction(store.slug, empty, details())).problem).toBe("bad_passphrase");
    expect((await linkPayfastAction(store.slug, empty, details())).problem).toBe("unavailable");
    expect(fetch).toHaveBeenCalledTimes(10);
  });

  it("lets one store be checked 10 times in 15 minutes, whoever its owners are", async () => {
    process.env.RATE_LIMIT = "on";
    const a = await makeUser("rls1");
    const b = await makeUser("rls2");
    const store = await makeStore(a.id);
    await prisma.storeMember.create({ data: { storeId: store.id, userId: b.id, role: "owner" } });
    payfastAnswers(401, "Merchant authorisation failed");
    signIn(a);
    for (let i = 0; i < 6; i += 1) expect((await linkPayfastAction(store.slug, empty, details())).problem).toBe("bad_passphrase");
    signIn(b);
    for (let i = 0; i < 4; i += 1) expect((await linkPayfastAction(store.slug, empty, details())).problem).toBe("bad_passphrase");
    expect((await linkPayfastAction(store.slug, empty, details())).problem).toBe("unavailable");
    expect(fetch).toHaveBeenCalledTimes(10);
  });

  it("is the owner's: staff and other owners can't link or switch", async () => {
    const owner = await makeUser("own");
    const staff = await makeUser("staff");
    const other = await makeUser("other");
    const store = await makeStore(owner.id, { payfastMerchantId: MID, payfastMerchantKey: MKEY, paystackPublicKey: fakeKey("pk", "test", "pubkey"), paystackSecretKey: "sealed", paystackLinkedAt: new Date() });
    await prisma.storeMember.create({ data: { storeId: store.id, userId: staff.id, role: "staff" } });
    payfastAnswers(200);
    for (const who of [staff, other]) {
      signIn(who);
      expect(await outcome(() => page(store.slug, "payfast-details"))).toBe("NOT_FOUND");
      expect(await outcome(() => linkPayfastAction(store.slug, empty, details({ merchantKey: "otherkey" })))).toBe("NOT_FOUND");
      expect(await outcome(() => switchToPaystackAction(store.slug))).toBe("NOT_FOUND");
    }
    expect(fetch).not.toHaveBeenCalled();
    const after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect([after.paymentProvider, after.payfastMerchantKey]).toEqual(["payfast", MKEY]);
  });
});

describe("switching to Paystack", () => {
  it("opens Paystack's linking steps when it isn't linked, and changes nothing", async () => {
    const u = await makeUser("sp1");
    const store = await makeStore(u.id, { payfastMerchantId: MID, payfastMerchantKey: MKEY });
    signIn(u);
    expect(await outcome(() => switchToPaystackAction(store.slug))).toBe(`REDIRECT /dashboard/${store.slug}/settings/payments?step=paystack`);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).paymentProvider).toBe("payfast");
  });

  it("PS-form-reenter: a saved secret that can't be opened asks for the keys again, and nothing switches until they pass", async () => {
    const u = await makeUser("sp3");
    const oldPk = fakeKey("pk", "test", "sp3");
    const store = await makeStore(u.id, { payfastMerchantId: MID, payfastMerchantKey: MKEY, paystackPublicKey: oldPk, paystackSecretKey: "sealed-but-unreadable", paystackLinkedAt: new Date() });
    signIn(u);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await outcome(() => switchToPaystackAction(store.slug))).toBe(`REDIRECT /dashboard/${store.slug}/settings/payments?step=paystack-reenter`);
      expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).paymentProvider).toBe("payfast");

      // The drawn screen: amber banner, both key boxes empty, Cancel back to the tab.
      const markup = await html(page(store.slug, "paystack-reenter"));
      const words = text(markup);
      expect(words).toContain(
        "Paste your Paystack keys again Kgosi couldn’t use the Paystack keys it saved, so it needs them again before shoppers can pay with Paystack. Shoppers still pay with PayFast until then.",
      );
      expect(words).toContain("Your Paystack details");
      expect(markup).not.toContain(oldPk);
      expect(markup).not.toContain("sealed-but-unreadable");
      expect(markup).toMatch(/name="publicKey"(?![^>]*value="[^"])/);
      expect(markup).toMatch(new RegExp(`href="/dashboard/${store.slug}/settings/payments"[^>]*>Cancel`));

      // A check that fails saves nothing and keeps shoppers on PayFast.
      const newPk = fakeKey("pk", "test", "sp3new");
      const newSk = fakeKey("sk", "test", "sp3new");
      vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 401, json: async () => ({ status: false }) })));
      expect(await linkPaystackAction(store.slug, { publicKey: "" }, form({ publicKey: newPk, secretKey: newSk }))).toEqual({ publicKey: newPk, problem: "rejected" });
      expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: "paystack_linked" } })).toBe(0);
      let after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
      expect([after.paymentProvider, after.paystackPublicKey, after.paystackSecretKey]).toEqual(["payfast", oldPk, "sealed-but-unreadable"]);

      // A passing check saves the new keys sealed and switches shoppers to Paystack.
      vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ status: true, data: [] }) })));
      expect(await outcome(() => linkPaystackAction(store.slug, { publicKey: "" }, form({ publicKey: newPk, secretKey: newSk })))).toBe(
        `REDIRECT /dashboard/${store.slug}/settings/payments`,
      );
      after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
      expect([after.paymentProvider, after.paystackPublicKey, after.payfastMerchantId]).toEqual(["paystack", newPk, MID]);
      expect(decryptSecret(after.paystackSecretKey as string)).toBe(newSk);
      // EM-paystack-linked: only the public key's last three characters.
      const [mail] = await prisma.emailOutbox.findMany({ where: { storeId: store.id, kind: "paystack_linked" } });
      expect(mail.body).toContain(`Paystack, test mode\nPublic key ending ${newPk.slice(-3)}, linked on`);
      expect(mail.body + mail.html).not.toContain(newPk);
      expect(mail.body + mail.html).not.toContain(newSk);
      // Readable again: the re-enter step now falls back to the plain form.
      expect(text(await html(page(store.slug, "paystack-reenter")))).not.toContain("Paste your Paystack keys again");
    } finally {
      quiet.mockRestore();
    }
  });

  it("moves shoppers to Paystack when it is linked, keeping PayFast's details", async () => {
    const u = await makeUser("sp2");
    const store = await makeStore(u.id, { payfastMerchantId: MID, payfastMerchantKey: MKEY, paystackPublicKey: fakeKey("pk", "test", "sp2"), paystackSecretKey: encryptSecret(fakeKey("sk", "test", "sp2")), paystackLinkedAt: new Date() });
    signIn(u);
    expect(await outcome(() => switchToPaystackAction(store.slug))).toBe(`REDIRECT /dashboard/${store.slug}/settings/payments`);
    const after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect([after.paymentProvider, after.payfastMerchantId]).toEqual(["paystack", MID]);
  });
});
