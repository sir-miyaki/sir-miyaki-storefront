// Build plan step 4: Settings, Payments with Paystack (PS-choose, PS-start,
// PS-form, PS-error, PS-linked-test, PS-linked, PS-switch) against the test
// database: which screen shows, the words, who may use it, and linking.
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
import { decryptSecret } from "@/lib/crypto";
import PaymentsPage from "@/app/dashboard/[slug]/settings/payments/page";
import { linkPaystackAction, switchToPayfastAction } from "@/app/dashboard/actions";
import { linkedOn, parseStep, paymentsScreen, problemText } from "@/lib/dashboard/payments-tab";
import { settingsTabs } from "@/lib/dashboard/plan-tab";
import { moreSections } from "@/lib/dashboard/more";
import { todoSteps } from "@/lib/dashboard/overview";
import { fakeKey } from "./support/fake-keys";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const userIds: string[] = [];
const storeIds: string[] = [];
const PK = fakeKey("pk", "test", "pubkey");
const SK = fakeKey("sk", "test", "linkpaystack");

async function makeUser(tag: string) {
  const id = `pay-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" };
}
async function makeStore(owner: string, data: Record<string, unknown> = {}) {
  const slug = `pay-${SUFFIX}-${storeIds.length}`;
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
const page = (slug: string, step?: string) => PaymentsPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(step ? { step } : {}) });
const form = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
/** Paystack's balance check: answers with this status. */
const paystackAnswers = (status: number) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: status === 200, status, json: async () => (status === 200 ? { status: true, data: [] } : { status: false }) })),
  );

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
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("which Payments screen shows", () => {
  const base = { slug: "s", paymentProvider: "payfast", payfastMerchantId: null, payfastMerchantKey: null, paystackSecretKey: null, paystackPublicKey: null, paystackLinkedAt: null, paystackWebhookAt: null, payfastPassphrase: null, usePlatformSandbox: false };
  const store = (extra: Record<string, unknown> = {}) => ({ ...base, ...extra }) as unknown as Parameters<typeof paymentsScreen>[0];
  const onPaystack = { paymentProvider: "paystack", paystackSecretKey: "x", paystackPublicKey: PK, paystackLinkedAt: new Date() };

  it("starts with the choice, and follows the steps", () => {
    expect(paymentsScreen(store(), null).kind).toBe("choose");
    expect(paymentsScreen(store(), "paystack").kind).toBe("paystack-start");
    expect(paymentsScreen(store(), "paystack-details").kind).toBe("paystack-form");
    // Switching needs Paystack in use first.
    expect(paymentsScreen(store(), "switch").kind).toBe("choose");
  });

  it("shows Paystack linked, and the switch from it", () => {
    expect(paymentsScreen(store(onPaystack), null).kind).toBe("paystack-linked");
    expect(paymentsScreen(store(onPaystack), "choose").kind).toBe("choose");
    expect(paymentsScreen(store(onPaystack), "switch")).toEqual({ kind: "paystack-switch", payfastLinked: false });
    expect(paymentsScreen(store({ ...onPaystack, payfastMerchantId: "10012345", payfastMerchantKey: "k" }), "switch")).toEqual({
      kind: "paystack-switch",
      payfastLinked: true,
    });
  });

  it("shows PayFast linked (FC-linked) for a store paid with PayFast, and its switch", () => {
    const pf = { payfastMerchantId: "10012345", payfastMerchantKey: "k", payfastLinkedAt: null };
    expect(paymentsScreen(store(pf), null)).toEqual({ kind: "payfast-linked", view: { merchantId: "10012345", linkedAt: null } });
    expect(paymentsScreen(store(pf), "switch")).toEqual({ kind: "payfast-switch", paystackLinked: false });
    // Paystack linked but shoppers still on PayFast: FC-switch-linked.
    const both = store({ ...onPaystack, ...pf, paymentProvider: "payfast" });
    expect(paymentsScreen(both, null).kind).toBe("payfast-linked");
    expect(paymentsScreen(both, "switch")).toEqual({ kind: "payfast-switch", paystackLinked: true });
    expect(paymentsScreen(store(), "payfast").kind).toBe("payfast-start");
    expect(paymentsScreen(store(), "payfast-details").kind).toBe("payfast-form");
  });

  it("says PayFast is linked only when checkout really uses the owner's own PayFast", () => {
    const pf = { payfastMerchantId: "10012345", payfastMerchantKey: "k", payfastLinkedAt: null };
    // Kgosi's own sandbox account takes the payments on staging.
    expect(paymentsScreen(store({ ...pf, usePlatformSandbox: true }), null).kind).toBe("choose");
    // Checkout is set to Paystack, which isn't linked: nothing is linked in use.
    expect(paymentsScreen(store({ ...pf, paymentProvider: "paystack" }), null).kind).toBe("choose");
    expect(paymentsScreen(store({ ...pf, paymentProvider: "paystack" }), "switch").kind).toBe("choose");
    process.env.PAYFAST_MODE = "off";
    expect(paymentsScreen(store(pf), null).kind).toBe("choose");
    process.env.PAYFAST_MODE = "sandbox";
    expect(paymentsScreen(store(pf), null).kind).toBe("payfast-linked");
  });

  it("reads only the known steps", () => {
    for (const s of ["choose", "paystack", "paystack-details", "payfast", "payfast-details", "switch"]) expect(parseStep(s)).toBe(s);
    for (const s of [undefined, "", "payfast-older", ["paystack"], "../x"]) expect(parseStep(s as string)).toBeNull();
  });

  it("dates the link in South Africa's time", () => {
    expect(linkedOn(new Date("2026-12-22T22:30:00Z"))).toBe("23 December 2026");
  });
});

describe("the words for a check that didn't pass", () => {
  it("PS-error: a secret key from another account", () => {
    expect(problemText("rejected")).toEqual({
      title: "Paystack didn’t accept these details",
      text: "Copy the secret key from the same Paystack account and paste it again. Nothing was saved.",
      field: { name: "secretKey", text: "Paystack says this secret key doesn’t belong to the same account as the public key." },
    });
  });

  it("names the field for each kind of key problem, and none when Paystack can't be reached", () => {
    expect(problemText("bad_public_key")).toEqual({
      title: "Paystack didn’t accept these details",
      text: "Nothing was saved.",
      field: { name: "publicKey", text: "That doesn’t look like a public key. It starts with pk_test_ or pk_live_." },
    });
    expect(problemText("bad_secret_key").field?.text).toBe("That doesn’t look like a secret key. It starts with sk_test_ or sk_live_.");
    expect(problemText("open_payments")).toEqual({
      title: "A shopper may still be paying with your old Paystack account",
      text: "Try again in 24 hours, once those payments are done. Nothing was saved.",
    });
    expect(problemText("bad_secret_key").field?.name).toBe("secretKey");
    expect(problemText("mixed_modes").field?.text).toBe("One key is for testing and the other for real payments. Use two of the same kind.");
    expect(problemText("wrong_mode").field?.text).toBe("These keys are for real payments. Use your test keys, which start with pk_test_ and sk_test_.");
    process.env.PAYSTACK_MODE = "live";
    expect(problemText("wrong_mode").field?.text).toBe("These keys are for testing. Use your live keys, which start with pk_live_ and sk_live_.");
    expect(problemText("unavailable")).toEqual({ title: "Kgosi couldn’t reach Paystack just now", text: "Nothing was saved. Try again in a minute." });
    expect(problemText("off").field).toBeUndefined();
    expect(problemText("open_payments").title).toBe("A shopper may still be paying with your old Paystack account");
  });
});

describe("the Payments page", () => {
  it("PS-choose: word for word, with both ways to link", async () => {
    const u = await makeUser("choose");
    const store = await makeStore(u.id);
    signIn(u);
    const markup = await html(page(store.slug));
    const t = text(markup);
    expect(t).toContain("Settings Payments Store details Look Payments Delivery Plan");
    expect(t).toContain("warning No payment provider is linked yet Shoppers can browse your store but can’t pay yet.");
    expect(t).toContain(
      "Choose how shoppers pay you Pick the one you already use, or the one you’d like to open an account with. payments PayFast Shoppers pay on PayFast’s page. You need your merchant ID, merchant key and passphrase. Link PayFast payments Paystack Shoppers pay on Paystack’s page. You need your public key and secret key, and you paste one Kgosi link into Paystack. Link Paystack Either way the money goes straight to you, and Kgosi takes nothing from your sales. Each one charges its own fees. Shoppers use one at a time, and you can switch later.",
    );
    expect(markup).toContain(`href="/dashboard/${store.slug}/settings/payments" aria-current="page"`);
    expect(markup).toContain(`href="/dashboard/${store.slug}/settings/payments?step=paystack"`);
    // Link PayFast opens FC-start.
    expect(markup).toMatch(new RegExp(`href="/dashboard/${store.slug}/settings/payments\\?step=payfast" class="[^"]+">Link PayFast`));
  });

  it("PS-start: the steps and the webhook link", async () => {
    const u = await makeUser("start");
    const store = await makeStore(u.id);
    signIn(u);
    const markup = await html(page(store.slug, "paystack"));
    const t = text(markup);
    expect(markup).toContain('href="https://dashboard.paystack.com/#/signup" target="_blank" rel="noopener noreferrer"');
    expect(t).toContain("warning Paystack is not linked Shoppers can browse your store but can’t pay yet.");
    expect(t).toContain(
      "Link your Paystack account Shoppers pay on Paystack’s page and the money goes straight to you. Kgosi takes nothing from your sales. Sign in to Paystack and open Settings, then API Keys & Webhooks. Paste your Kgosi webhook link (below) in Webhook URL and save. Copy your public key and secret key. Paste them here and check them.",
    );
    expect(t).toContain(
      `Your Kgosi webhook link https://kgosi.shop/pay/paystack/${store.slug} content_copy Copy Paste it on Paystack under Settings, then API Keys & Webhooks, in Webhook URL. It tells Kgosi the moment a shopper has paid. Start linking I don’t have Paystack yet Use PayFast instead`,
    );
  });

  it("PS-form: both keys, the secret key never filled in", async () => {
    const u = await makeUser("form");
    const store = await makeStore(u.id, { paystackPublicKey: PK, paystackSecretKey: "sealed" });
    signIn(u);
    const markup = await html(page(store.slug, "paystack-details"));
    const t = text(markup);
    expect(t).toContain(
      "Your Paystack details Find these on Paystack under Settings, then API Keys & Webhooks. Keep the secret key private. Public key Starts with pk_test_ for testing or pk_live_ for real payments. Secret key Starts with sk_test_ or sk_live_. Kgosi stores it encrypted.",
    );
    expect(t).toContain("Check and link Cancel");
    expect(markup).toMatch(new RegExp(String.raw`<input type="text" required="" autoComplete="off" spellCheck="false" maxLength="200" class="[^"]+" name="publicKey" value="${PK}"\/>`));
    // The secret key's box is always empty.
    expect(markup).toMatch(/<input type="password" required="" autoComplete="new-password" spellCheck="false" maxLength="200" class="[^" ]+" name="secretKey"\/>/);
    expect(markup).not.toContain("sealed");
  });

  it("PS-linked-test and PS-linked", async () => {
    const u = await makeUser("linked");
    const linkedAt = new Date("2026-12-23T08:00:00Z");
    const test = await makeStore(u.id, { paymentProvider: "paystack", paystackPublicKey: PK, paystackSecretKey: "sealed", paystackLinkedAt: linkedAt, paystackWebhookAt: new Date() });
    const live = await makeStore(u.id, { paymentProvider: "paystack", paystackPublicKey: "pk_live_2b7e90c4f18a3d65e0b9", paystackSecretKey: "sealed", paystackLinkedAt: linkedAt });
    signIn(u);
    expect(text(await html(page(test.slug)))).toContain(
      `science Paystack is linked in test mode Shoppers can try your checkout, but no real money moves. Add your live keys when you’re ready to take payments. Paystack Public key ${PK} Mode Test Linked on 23 December 2026 Webhook Paystack reached Kgosi Add live keys Back to overview`,
    );
    const liveText = text(await html(page(live.slug)));
    expect(liveText).toContain(
      "check_circle Paystack is linked Shoppers can now pay you on Paystack’s page. You keep all of it. Paystack Public key pk_live_2b7e90c4f18a3d65e0b9 Mode Live Linked on 23 December 2026 Back to overview Change details Switch to PayFast",
    );
    // The test payment row waits for its drawing.
    expect(liveText).not.toContain("Test payment");
    // PS-linked-test-waiting: before Paystack has reached Kgosi.
    await prisma.store.update({ where: { id: test.id }, data: { paystackWebhookAt: null } });
    const waiting = await html(page(test.slug));
    expect(text(waiting)).toContain(
      "Linked on 23 December 2026 Webhook progress_activity Waiting for Paystack’s first notice Kgosi hears from Paystack once a shopper pays, or when you send a test notice from Paystack, under Settings, then API Keys & Webhooks. Add live keys Back to overview",
    );
    expect(waiting).toContain("font-size:16px;color:#A8874A");
    // A live store shows no Webhook row, as PS-linked draws.
    expect(liveText).not.toContain("Webhook");
  });

  it("PS-switch, with PayFast not linked yet", async () => {
    const u = await makeUser("switch");
    const store = await makeStore(u.id, { paymentProvider: "paystack", paystackPublicKey: PK, paystackSecretKey: "sealed", paystackLinkedAt: new Date() });
    signIn(u);
    expect(text(await html(page(store.slug, "switch")))).toContain(
      "Switch shoppers to PayFast? PayFast needs to be linked first. Switching takes you to its linking steps. From now on, shoppers pay on PayFast’s page. Orders already paid with Paystack stay as they are, and their refunds still go through Paystack. Your Paystack details stay saved, so you can switch back. Switch to PayFast Keep Paystack",
    );
  });

  it("shows a store paid with PayFast its own screen, and PS-switch-linked once PayFast is linked", async () => {
    const u = await makeUser("pf");
    const payfast = await makeStore(u.id, { payfastMerchantId: "10012345", payfastMerchantKey: "abc" });
    const both = await makeStore(u.id, { paymentProvider: "paystack", paystackPublicKey: PK, paystackSecretKey: "sealed", paystackLinkedAt: new Date(), payfastMerchantId: "10012345", payfastMerchantKey: "abc" });
    signIn(u);
    expect(text(await html(page(payfast.slug)))).toContain("PayFast Merchant ID 10012345 Back to overview Change details Switch to Paystack");
    const t = text(await html(page(both.slug, "switch")));
    // PS-switch-linked.
    expect(t).toContain("Switch shoppers to PayFast? PayFast is already linked, so shoppers pay there as soon as you switch. From now on, shoppers pay on PayFast’s page.");
    expect(t).not.toContain("PayFast needs to be linked first");
  });

  it("is the owner's: staff and people outside the store don't get it", async () => {
    const owner = await makeUser("own");
    const staff = await makeUser("staff");
    const store = await makeStore(owner.id);
    await prisma.storeMember.create({ data: { storeId: store.id, userId: staff.id, role: "staff" } });
    signIn(staff);
    expect(await outcome(() => page(store.slug))).toBe("NOT_FOUND");
    expect(await outcome(() => linkPaystackAction(store.slug, { publicKey: "" }, form({ publicKey: PK, secretKey: SK })))).toBe("NOT_FOUND");
    expect(await outcome(() => switchToPayfastAction(store.slug))).toBe("NOT_FOUND");
    signIn(null);
    expect(await outcome(() => page(store.slug))).toMatch(/^REDIRECT \/signin/);
  });
});

describe("linking Paystack", () => {
  it("checks the keys, saves the secret key sealed and moves shoppers to Paystack", async () => {
    const u = await makeUser("link");
    const store = await makeStore(u.id);
    signIn(u);
    paystackAnswers(200);
    expect(await outcome(() => linkPaystackAction(store.slug, { publicKey: "" }, form({ publicKey: ` ${PK} `, secretKey: SK })))).toBe(
      `REDIRECT /dashboard/${store.slug}/settings/payments`,
    );
    // Paystack's balance check, with the store's own secret key and a time limit.
    const [url, init] = (fetch as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0];
    expect(url).toBe("https://api.paystack.co/balance");
    expect(new Headers(init.headers).get("authorization")).toBe(`Bearer ${SK}`);
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(after.paymentProvider).toBe("paystack");
    expect(after.paystackPublicKey).toBe(PK);
    expect(after.paystackSecretKey).not.toBe(SK);
    expect(decryptSecret(after.paystackSecretKey as string)).toBe(SK);
  });

  it("PS-error: saves nothing and gives back only the public key", async () => {
    const u = await makeUser("wrong");
    const store = await makeStore(u.id);
    signIn(u);
    paystackAnswers(401);
    const rejected = await linkPaystackAction(store.slug, { publicKey: "" }, form({ publicKey: PK, secretKey: SK }));
    expect(rejected).toEqual({ publicKey: PK, problem: "rejected" });
    // The secret key never comes back.
    expect(JSON.stringify(rejected)).not.toContain(SK);
    paystackAnswers(500);
    expect(await linkPaystackAction(store.slug, { publicKey: "" }, form({ publicKey: PK, secretKey: SK }))).toEqual({ publicKey: PK, problem: "unavailable" });
    expect(await linkPaystackAction(store.slug, { publicKey: "" }, form({ publicKey: "nope", secretKey: SK }))).toEqual({ publicKey: "nope", problem: "bad_public_key" });
    expect(await linkPaystackAction(store.slug, { publicKey: "" }, form({}))).toEqual({ publicKey: "", problem: "bad_public_key" });
    // Anything past 200 characters is cut before it is checked.
    const long = await linkPaystackAction(store.slug, { publicKey: "" }, form({ publicKey: `pk_test_${"a".repeat(400)}`, secretKey: SK }));
    expect(long.publicKey).toHaveLength(200);
    process.env.PAYSTACK_MODE = "off";
    expect(await linkPaystackAction(store.slug, { publicKey: "" }, form({ publicKey: PK, secretKey: SK }))).toEqual({ publicKey: PK, problem: "off" });
    const after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(after.paymentProvider).toBe("payfast");
    expect(after.paystackSecretKey).toBeNull();
  });
});

describe("trying keys", () => {
  it("lets one person check keys 10 times in 15 minutes", async () => {
    process.env.RATE_LIMIT = "on";
    const u = await makeUser("rl");
    const store = await makeStore(u.id);
    signIn(u);
    paystackAnswers(401);
    for (let i = 0; i < 10; i += 1) {
      expect((await linkPaystackAction(store.slug, { publicKey: "" }, form({ publicKey: PK, secretKey: SK }))).problem).toBe("rejected");
    }
    expect((await linkPaystackAction(store.slug, { publicKey: "" }, form({ publicKey: PK, secretKey: SK }))).problem).toBe("unavailable");
    expect(fetch).toHaveBeenCalledTimes(10);
  });

  it("can't touch another owner's store", async () => {
    const a = await makeUser("a");
    const b = await makeUser("b");
    const theirs = await makeStore(b.id, { paymentProvider: "paystack", paystackPublicKey: PK, paystackSecretKey: "sealed", paystackLinkedAt: new Date(), payfastMerchantId: "10012345", payfastMerchantKey: "abc" });
    signIn(a);
    paystackAnswers(200);
    expect(await outcome(() => linkPaystackAction(theirs.slug, { publicKey: "" }, form({ publicKey: PK, secretKey: SK })))).toBe("NOT_FOUND");
    expect(await outcome(() => switchToPayfastAction(theirs.slug))).toBe("NOT_FOUND");
    const after = await prisma.store.findUniqueOrThrow({ where: { id: theirs.id } });
    expect([after.paymentProvider, after.paystackSecretKey]).toEqual(["paystack", "sealed"]);
  });
});

describe("switching to PayFast", () => {
  it("doesn't switch when PayFast's saved passphrase can't be opened", async () => {
    const u = await makeUser("sw3");
    const store = await makeStore(u.id, { paymentProvider: "paystack", paystackPublicKey: PK, paystackSecretKey: "sealed", paystackLinkedAt: new Date(), payfastMerchantId: "10012345", payfastMerchantKey: "abc", payfastPassphrase: "not-sealed" });
    signIn(u);
    expect(await outcome(() => switchToPayfastAction(store.slug))).toBe(`REDIRECT /dashboard/${store.slug}/settings/payments?step=payfast`);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).paymentProvider).toBe("paystack");
  });

  it("opens PayFast's linking steps when PayFast isn't linked, and changes nothing", async () => {
    const u = await makeUser("sw1");
    const store = await makeStore(u.id, { paymentProvider: "paystack", paystackPublicKey: PK, paystackSecretKey: "sealed", paystackLinkedAt: new Date() });
    signIn(u);
    expect(await outcome(() => switchToPayfastAction(store.slug))).toBe(`REDIRECT /dashboard/${store.slug}/settings/payments?step=payfast`);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).paymentProvider).toBe("paystack");
  });

  it("moves shoppers to PayFast when it is linked, keeping Paystack's details", async () => {
    const u = await makeUser("sw2");
    const store = await makeStore(u.id, {
      paymentProvider: "paystack",
      paystackPublicKey: PK,
      paystackSecretKey: "sealed",
      paystackLinkedAt: new Date(),
      payfastMerchantId: "10012345",
      payfastMerchantKey: "abc",
    });
    signIn(u);
    expect(await outcome(() => switchToPayfastAction(store.slug))).toBe(`REDIRECT /dashboard/${store.slug}/settings/payments`);
    const after = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(after.paymentProvider).toBe("payfast");
    expect(after.paystackSecretKey).toBe("sealed");
  });
});

describe("links to Payments", () => {
  it("the Settings tabs, the phone's More list and the to-do list open Payments", () => {
    expect(settingsTabs("amahle").find((t) => t.label === "Payments")?.href).toBe("/dashboard/amahle/settings/payments");
    expect(
      moreSections("amahle")
        .flatMap((s) => s.rows)
        .find((r) => r.label === "Payments")?.href,
    ).toBe("/dashboard/amahle/settings/payments");
    const steps = todoSteps({ slug: "amahle" } as Parameters<typeof todoSteps>[0], 0);
    expect(steps.find((s) => s.label === "Link PayFast so shoppers can pay you")?.href).toBe("/dashboard/amahle/settings/payments");
  });
});
