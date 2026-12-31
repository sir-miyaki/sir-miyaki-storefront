// More shop and platform library checks: loading orders and stores for the
// storefront, the PayFast helpers, the sign-in and store-access guards, claim
// links, and the older drop checkout (lib/order.ts). Every database row made
// here carries a random suffix and is removed in afterAll.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, randomBytes } from "node:crypto";

// Who is signed in, as the auth library would report it.
const session = vi.hoisted(() => ({
  current: null as null | { user: { id: string; email: string; name: string; role?: string | null } },
}));
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: async () => session.current } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

import { prisma } from "@/lib/db";
import {
  amountToCents,
  apiSignature,
  buildForm,
  cancelSubscription,
  centsToAmount,
  confirmWithPayfast,
  itnSignatureOk,
  paramString,
  payfastMode,
  pfEncode,
  platformMerchant,
  processUrl,
  signFields,
  trialCardMode,
  verifyItn,
  type Fetcher,
  type MerchantCreds,
} from "@/lib/payfast";
import { loadOrder, orderPayForm } from "@/lib/shop/order";
import { activeProducts, decodeParam, loadStore } from "@/lib/shop/store";
import { newReference } from "@/lib/shop/reference";
import {
  adminClaimOpen,
  claimAdmin,
  getViewer,
  newClaimToken,
  redeemClaim,
  requireAdmin,
  requireStoreAccess,
  requireViewer,
  safeNext,
  type Viewer,
} from "@/lib/platform";
import { createCheckout, generateOrderId, ORDER_ID_ALPHABET } from "@/lib/order";
import type { CheckoutPayload } from "@/lib/schemas";

const SUFFIX = randomBytes(4).toString("hex");
const ENV_KEYS = [
  "PAYFAST_MODE",
  "PAYFAST_MERCHANT_ID",
  "PAYFAST_MERCHANT_KEY",
  "PAYFAST_PASSPHRASE",
  "PAYFAST_TRIAL_MODE",
  "BETTER_AUTH_URL",
  "APP_ENV",
] as const;
const savedEnv: Record<string, string | undefined> = {};
const storeIds: string[] = [];
const userIds: string[] = [];
const orderIds: string[] = [];
const productIds: string[] = [];
const dropIds: string[] = [];
const ghostStoreId = `ghost${SUFFIX}`;

const md5 = (s: string) => createHash("md5").update(s).digest("hex");
const SANDBOX: MerchantCreds = { merchantId: "test-merchant-1", merchantKey: "test-key-1", passphrase: "test pass", mode: "sandbox" };

/** The digest Next puts on notFound()/redirect() errors. */
async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}

async function makeUser(tag: string, role = "member"): Promise<Viewer> {
  const id = `shopmore-${tag}-${SUFFIX}`;
  const email = `shopmore-${tag}-${SUFFIX}@example.test`;
  await prisma.user.create({ data: { id, email, name: `More ${tag}`, role } });
  userIds.push(id);
  return { id, email, name: `More ${tag}`, role: role === "kgosi_admin" ? "kgosi_admin" : "member" };
}

function signIn(v: { id: string; email: string; name: string; role?: string | null } | null) {
  session.current = v ? { user: v } : null;
}

async function makeStore(tag: string, data: Record<string, unknown> = {}) {
  const store = await prisma.store.create({ data: { slug: `sm-${tag}-${SUFFIX}`, name: `More ${tag}`, ...data } });
  storeIds.push(store.id);
  return store;
}

beforeAll(() => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
});

beforeEach(() => signIn(null));

afterAll(async () => {
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.drop.deleteMany({ where: { id: { in: dropIds } } });
  await prisma.verification.deleteMany({
    where: { identifier: { in: [...storeIds, ghostStoreId].map((id) => `store-claim:${id}`) } },
  });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

describe("lib/shop/store", () => {
  it("decodes route params once and refuses malformed ones", () => {
    expect(decodeParam("red%20hat")).toBe("red hat");
    expect(decodeParam("%E0%A4%A")).toBeNull();
    expect(decodeParam("")).toBeNull();
    expect(decodeParam("x".repeat(81))).toBeNull();
    expect(decodeParam("x".repeat(80))).toHaveLength(80);
  });

  it("loads only real stores, and lists active products by sort order", async () => {
    expect(await loadStore(123 as unknown as string)).toBeNull();
    expect(await loadStore(`missing-${SUFFIX}`)).toBeNull();
    const store = await makeStore("products");
    expect((await loadStore(store.slug))?.subscription).toBeNull();
    await prisma.storeProduct.createMany({
      data: [
        { storeId: store.id, slug: "b", name: "Second", priceCents: 1, stock: 1, sortOrder: 2 },
        { storeId: store.id, slug: "a", name: "First", priceCents: 1, stock: 1, sortOrder: 1 },
        { storeId: store.id, slug: "c", name: "Off", priceCents: 1, stock: 1, active: false },
      ],
    });
    const list = await activeProducts(store.id);
    expect(list.map((p) => p.name)).toEqual(["First", "Second"]);
    // Only the fields a shopper may see (step 6 adds the aisle, sub-aisle,
    // Popular tick and the price per kilo fields a Grocery card shows; step 16
    // adds a Categories store's card line, label and product page parts, and
    // the gift stores' product parts).
    expect(Object.keys(list[0]).sort()).toEqual([
      "ageMin",
      "badge",
      "bagLine",
      "bagNote",
      "bigItem",
      "cardLine",
      "care",
      "category",
      "categoryId",
      "colours",
      "compareAtCents",
      "createdAt",
      "crumbName",
      "deliveryLine",
      "description",
      "featured",
      "fitNote",
      "fitRows",
      "fits",
      "galleryUrls",
      "goesWith",
      "hoverImageUrl",
      "id",
      "imageUrl",
      "likes",
      "madeOf",
      "makeDays",
      "name",
      "optionLabel",
      "packGrams",
      "pageKicker",
      "pdpKicker",
      "pdpTags",
      "personaliseDrawing",
      "personaliseLabel",
      "personaliseMax",
      "personaliseNote",
      "priceCents",
      "remindWeeks",
      "shortName",
      "similarSlug",
      "sizeDrawing",
      "sizes",
      "slug",
      "smallParts",
      "soldBy",
      "specs",
      "stock",
      "subCategoryId",
      "suits",
      "tag",
      "unitAmount",
      "unitApprox",
      "warningText",
      "warningTitle",
    ]);
    expect(list[0].sizes).toEqual([]);
  });
});

describe("lib/shop/order", () => {
  it("loads an order by reference inside its own store only", async () => {
    const store = await makeStore("orders");
    const other = await makeStore("orders-other");
    const reference = newReference();
    await prisma.storeOrder.create({
      data: {
        reference,
        storeId: store.id,
        email: "a@example.test",
        name: "A",
        address: "secret road",
        subtotalCents: 100,
        totalCents: 100,
        lines: { create: [{ name: "Z", unitCents: 50, qty: 1 }, { name: "Y", unitCents: 50, qty: 1 }] },
      },
    });
    const order = await loadOrder(store.id, reference);
    expect(order).toMatchObject({ reference, status: "pending_payment", totalCents: 100 });
    expect(order).not.toHaveProperty("address");
    expect(order).not.toHaveProperty("phone");
    expect(order!.lines).toHaveLength(2);
    expect(await loadOrder(other.id, reference)).toBeNull();
    expect(await loadOrder(store.id, "KG-ZZZZZZZZZZ")).toBeNull();
    expect(await loadOrder(store.id, "nope")).toBeNull();
    expect(await loadOrder(store.id, "%E0%A4%A")).toBeNull();
  });

  it("builds the PayFast form with the first name, the order's links and a short item name", () => {
    process.env.BETTER_AUTH_URL = "https://pay.example.test/";
    try {
      const form = orderPayForm(SANDBOX, { slug: "shop", name: "S".repeat(120) }, {
        reference: "KG-ABCDEFGHJK",
        name: "  Lerato   Dube ",
        email: "l@example.test",
        totalCents: 12345,
      });
      const get = (k: string) => form.fields.find(([n]) => n === k)?.[1];
      expect(form.action).toBe("https://sandbox.payfast.co.za/eng/process");
      expect(get("name_first")).toBe("Lerato");
      expect(get("amount")).toBe("123.45");
      expect(get("return_url")).toBe("https://pay.example.test/shop/order/KG-ABCDEFGHJK");
      expect(get("item_name")).toHaveLength(100);

      // A blank name sends no first name at all.
      const blank = orderPayForm(SANDBOX, { slug: "shop", name: "Shop" }, {
        reference: "KG-ABCDEFGHJK",
        name: "   ",
        email: "l@example.test",
        totalCents: 100,
      });
      expect(blank.fields.some(([n]) => n === "name_first")).toBe(false);
    } finally {
      process.env.BETTER_AUTH_URL = savedEnv.BETTER_AUTH_URL;
      if (savedEnv.BETTER_AUTH_URL === undefined) delete process.env.BETTER_AUTH_URL;
    }
  });
});

describe("lib/payfast", () => {
  const withEnv = (vars: Record<string, string | undefined>, fn: () => void) => {
    const before: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(vars)) {
      before[k] = process.env[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    try {
      fn();
    } finally {
      for (const [k, v] of Object.entries(before)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  };

  it("reads the mode and Kgosi's own account from the environment", () => {
    withEnv({ PAYFAST_MODE: " LIVE " }, () => expect(payfastMode()).toBe("live"));
    withEnv({ PAYFAST_MODE: "bogus" }, () => expect(payfastMode()).toBe("off"));
    withEnv({ PAYFAST_MODE: undefined }, () => {
      expect(payfastMode()).toBe("off");
      expect(platformMerchant()).toBeNull();
    });
    withEnv({ PAYFAST_MODE: "sandbox", PAYFAST_MERCHANT_ID: "test-merchant-1", PAYFAST_MERCHANT_KEY: undefined }, () =>
      expect(platformMerchant()).toBeNull(),
    );
    withEnv({ PAYFAST_MODE: "live", PAYFAST_MERCHANT_ID: undefined, PAYFAST_MERCHANT_KEY: "test-key-1" }, () =>
      expect(platformMerchant()).toBeNull(),
    );
    withEnv(
      { PAYFAST_MODE: "sandbox", PAYFAST_MERCHANT_ID: " test-merchant-1 ", PAYFAST_MERCHANT_KEY: "test-key-1", PAYFAST_PASSPHRASE: "  " },
      () =>
        expect(platformMerchant()).toEqual({
          merchantId: "test-merchant-1",
          merchantKey: "test-key-1",
          passphrase: null,
          mode: "sandbox",
        }),
    );
    withEnv({ PAYFAST_TRIAL_MODE: "tokenization" }, () => expect(trialCardMode()).toBe("tokenization"));
    withEnv({ PAYFAST_TRIAL_MODE: undefined }, () => expect(trialCardMode()).toBe("subscription"));
  });

  it("uses the live or sandbox address", () => {
    expect(processUrl("live")).toBe("https://www.payfast.co.za/eng/process");
    expect(processUrl("sandbox")).toBe("https://sandbox.payfast.co.za/eng/process");
  });

  it("converts amounts both ways", () => {
    expect(centsToAmount(5)).toBe("0.05");
    expect(amountToCents(" 12.5 ")).toBe(1250);
    expect(amountToCents("99.99")).toBe(9999);
    for (const bad of ["1e3", "-1", "1.234", "", "abc"]) expect(amountToCents(bad), bad).toBeNull();
  });

  it("builds the hosted form in PayFast's order, without blank fields", () => {
    const form = buildForm({ ...SANDBOX, mode: "live", passphrase: null }, {
      item_name: " Thing ",
      amount: "10.00",
      name_last: "  ",
      return_url: "https://r.example.test",
    });
    expect(form.action).toBe("https://www.payfast.co.za/eng/process");
    expect(form.fields.map(([k]) => k)).toEqual(["merchant_id", "merchant_key", "return_url", "amount", "item_name", "signature"]);
    expect(form.fields.find(([k]) => k === "item_name")?.[1]).toBe("Thing");
    expect(form.fields.at(-1)![1]).toBe(signFields(form.fields.slice(0, -1), null));
  });

  it("checks an ITN signature over every field, empty ones included", () => {
    const pairs: Array<[string, string]> = [["a", "1"], ["b", ""], ["c", "x y"]];
    const sig = md5(`${paramString(pairs)}&passphrase=${pfEncode("pp")}`);
    expect(itnSignatureOk([...pairs, ["signature", sig]], "pp")).toBe(true);
    expect(itnSignatureOk([...pairs, ["signature", sig.toUpperCase()]], "pp")).toBe(true);
    expect(itnSignatureOk([...pairs, ["signature", sig.slice(1)]], "pp")).toBe(false);
    expect(itnSignatureOk(pairs, "pp")).toBe(false);
    const noPass = md5(paramString(pairs));
    expect(itnSignatureOk([...pairs, ["signature", noPass]], null)).toBe(true);
    expect(itnSignatureOk([...pairs, ["signature", noPass]], "pp")).toBe(false);
  });

  it("asks PayFast to confirm a notice, and treats any failure as not confirmed", async () => {
    const calls: string[] = [];
    const ok: Fetcher = async (url, init) => {
      calls.push(`${init.method} ${url} ${String(init.body)}`);
      return { ok: true, text: async () => " VALID\n" };
    };
    expect(await confirmWithPayfast("live", [["a", "1"], ["signature", "x"]], ok)).toBe(true);
    expect(calls[0]).toBe("POST https://www.payfast.co.za/eng/query/validate a=1");
    expect(await confirmWithPayfast("sandbox", [], ok)).toBe(true);
    expect(calls[1]).toContain("https://sandbox.payfast.co.za/eng/query/validate");
    expect(await confirmWithPayfast("sandbox", [], async () => ({ ok: false, text: async () => "VALID" }))).toBe(false);
    expect(await confirmWithPayfast("sandbox", [], async () => ({ ok: true, text: async () => "INVALID" }))).toBe(false);
    expect(
      await confirmWithPayfast("sandbox", [], async () => {
        throw new Error("network down");
      }),
    ).toBe(false);
  });

  it("verifies a notice step by step", async () => {
    const creds = { ...SANDBOX, passphrase: "pp" };
    const sign = (pairs: Array<[string, string]>) =>
      [...pairs, ["signature", md5(`${paramString(pairs)}&passphrase=pp`)]] as Array<[string, string]>;
    const good = sign([["merchant_id", creds.merchantId], ["amount_gross", "10.00"]]);
    const yes: Fetcher = async () => ({ ok: true, text: async () => "VALID" });
    const no: Fetcher = async () => ({ ok: true, text: async () => "INVALID" });
    expect(await verifyItn({ pairs: good, creds, expectedCents: 1000, fetcher: yes })).toEqual({ ok: true, reason: "ok" });
    expect((await verifyItn({ pairs: good, creds, expectedCents: 999, fetcher: yes })).reason).toBe("wrong_amount");
    expect((await verifyItn({ pairs: good, creds, expectedCents: 1000, fetcher: no })).reason).toBe("not_confirmed");
    const other = sign([["merchant_id", "someone-else"], ["amount_gross", "10.00"]]);
    expect((await verifyItn({ pairs: other, creds, expectedCents: 1000, fetcher: yes })).reason).toBe("wrong_merchant");
    const junk = sign([["merchant_id", creds.merchantId], ["amount_gross", "ten"]]);
    expect((await verifyItn({ pairs: junk, creds, expectedCents: 1000, fetcher: yes })).reason).toBe("wrong_amount");
    const noAmount = sign([["merchant_id", creds.merchantId]]);
    expect((await verifyItn({ pairs: noAmount, creds, expectedCents: 0, fetcher: yes })).reason).toBe("wrong_amount");
    expect((await verifyItn({ pairs: good, creds: { ...creds, passphrase: "nope" }, expectedCents: 1000 })).reason).toBe(
      "bad_signature",
    );
  });

  it("signs API calls over sorted values", () => {
    expect(apiSignature({ b: "2", a: "x y" }, null)).toBe(md5("a=x+y&b=2"));
    expect(apiSignature({ b: "2", a: "1" }, " pp ")).toBe(md5("a=1&b=2&passphrase=pp"));
  });

  it("cancels a subscription only for a sane token, in test mode on the sandbox", async () => {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const fetcher: Fetcher = async (url, init) => {
      seen.push({ url, init });
      return { ok: true, text: async () => "" };
    };
    expect(await cancelSubscription(SANDBOX, "bad token!", fetcher)).toBe(false);
    expect(seen).toHaveLength(0);

    expect(await cancelSubscription(SANDBOX, "tok-12345678", fetcher)).toBe(true);
    expect(seen[0].url).toBe("https://api.payfast.co.za/subscriptions/tok-12345678/cancel?testing=true");
    expect(seen[0].init.method).toBe("PUT");
    const headers = seen[0].init.headers as Record<string, string>;
    expect(headers["merchant-id"]).toBe("test-merchant-1");
    // An ISO-8601 time that says it is UTC: PayFast reads a time with no offset as GMT+2.
    expect(headers.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00$/);
    expect(Math.abs(Date.parse(headers.timestamp) - Date.now())).toBeLessThan(60_000);
    expect(headers.signature).toBe(
      apiSignature({ "merchant-id": headers["merchant-id"], version: "v1", timestamp: headers.timestamp }, SANDBOX.passphrase),
    );

    expect(await cancelSubscription({ ...SANDBOX, mode: "live" }, "tok-12345678", fetcher)).toBe(true);
    expect(seen[1].url).toBe("https://api.payfast.co.za/subscriptions/tok-12345678/cancel");
    expect(await cancelSubscription(SANDBOX, "tok-12345678", async () => ({ ok: false, text: async () => "" }))).toBe(false);
    expect(
      await cancelSubscription(SANDBOX, "tok-12345678", async () => {
        throw new Error("network down");
      }),
    ).toBe(false);
  });
});

describe("lib/platform: who is signed in", () => {
  it("reads the viewer from the session, with a lower-case email", async () => {
    expect(await getViewer()).toBeNull();
    signIn({ id: "u1", email: "Mixed@Example.TEST", name: "M", role: "kgosi_admin" });
    expect(await getViewer()).toEqual({ id: "u1", email: "mixed@example.test", name: "M", role: "kgosi_admin" });
    signIn({ id: "u2", email: "a@example.test", name: "A", role: null });
    expect((await getViewer())?.role).toBe("member");
  });

  it("only follows same-site paths after sign-in", () => {
    expect(safeNext("/dashboard/shop?tab=1")).toBe("/dashboard/shop?tab=1");
    for (const bad of [null, undefined, "", "https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example"]) {
      expect(safeNext(bad), String(bad)).toBe("/dashboard");
    }
    expect(safeNext("/" + "x".repeat(2000), "/home")).toBe("/home");
  });

  it("sends signed-out people to sign in and keeps non-admins out of the CRM", async () => {
    const out = await nextError(requireViewer("/dashboard/x"));
    expect(out).toContain("NEXT_REDIRECT");
    expect(out).toContain("/signin?next=%2Fdashboard%2Fx");
    expect(await nextError(requireAdmin())).toContain("/signin?next=%2Fcrm");

    signIn({ id: "u3", email: "m@example.test", name: "M", role: "member" });
    expect((await requireViewer("/x")).id).toBe("u3");
    expect(await nextError(requireAdmin())).toMatch(/404/);
    signIn({ id: "u4", email: "k@example.test", name: "K", role: "kgosi_admin" });
    expect((await requireAdmin()).role).toBe("kgosi_admin");
  });

  it("lets the first person claim admin on staging only", async () => {
    const user = await makeUser("claimer");
    delete process.env.APP_ENV;
    try {
      expect(await adminClaimOpen(user.email)).toBe(false);
      expect(await claimAdmin(user)).toBe(false);

      process.env.APP_ENV = "staging";
      const adminsBefore = await prisma.user.count({ where: { role: "kgosi_admin" } });
      expect(await adminClaimOpen(user.email)).toBe(adminsBefore === 0);
      // Only one claim can win; once someone is admin, claims are refused.
      expect(await claimAdmin(user)).toBe(adminsBefore === 0);
      expect(await claimAdmin(user)).toBe(false);
      expect(await adminClaimOpen(user.email)).toBe(false);
    } finally {
      if (savedEnv.APP_ENV === undefined) delete process.env.APP_ENV;
      else process.env.APP_ENV = savedEnv.APP_ENV;
    }
  });
});

describe("lib/platform: store access and claim links", () => {
  let owner: Viewer;
  let staff: Viewer;
  let stranger: Viewer;
  let store: { id: string; slug: string };

  beforeAll(async () => {
    owner = await makeUser("owner");
    staff = await makeUser("staff");
    stranger = await makeUser("stranger");
    store = await makeStore("access", { pendingOwnerEmail: owner.email.toUpperCase() });
    await prisma.storeMember.create({ data: { storeId: store.id, userId: staff.id, role: "staff" } });
  });

  it("lets only members in, and staff only where allowed", async () => {
    expect(await nextError(requireStoreAccess(store.slug))).toContain(`/signin?next=${encodeURIComponent(`/dashboard/${store.slug}`)}`);
    signIn(stranger);
    expect(await nextError(requireStoreAccess(store.slug))).toMatch(/404/);
    expect(await nextError(requireStoreAccess(`missing-${SUFFIX}`))).toMatch(/404/);
    signIn(staff);
    expect((await requireStoreAccess(store.slug)).role).toBe("staff");
    expect(await nextError(requireStoreAccess(store.slug, ["owner"]))).toMatch(/404/);
  });

  it("refuses malformed, unknown, tampered and expired claim links", async () => {
    expect(await redeemClaim(owner, "no-dot-here")).toEqual({ ok: false, reason: "invalid" });
    expect(await redeemClaim(owner, ".starts-with-dot")).toEqual({ ok: false, reason: "invalid" });
    expect(await redeemClaim(owner, `unknown${SUFFIX}.token`)).toEqual({ ok: false, reason: "invalid" });

    const link = await newClaimToken(store.id);
    expect(link.startsWith(`${store.id}.`)).toBe(true);
    expect(await redeemClaim(owner, `${link}x`)).toEqual({ ok: false, reason: "invalid" });

    // Only the hash is kept, and a new link replaces the old one.
    const rows = await prisma.verification.findMany({ where: { identifier: `store-claim:${store.id}` } });
    expect(rows).toHaveLength(1);
    expect(rows[0].value).not.toBe(link.split(".")[1]);
    await prisma.verification.update({ where: { id: rows[0].id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await redeemClaim(owner, link)).toEqual({ ok: false, reason: "expired" });

    // A link for a store that no longer exists.
    const ghost = await newClaimToken(ghostStoreId);
    expect(await redeemClaim(owner, ghost)).toEqual({ ok: false, reason: "invalid" });
  });

  it("makes the invited person the owner, once", async () => {
    const link = await newClaimToken(store.id);
    expect(await redeemClaim(stranger, link)).toEqual({ ok: false, reason: "wrong_email" });
    // The invite email is matched without regard to case.
    expect(await redeemClaim(owner, link)).toEqual({ ok: true, slug: store.slug });
    const member = await prisma.storeMember.findUnique({ where: { storeId_userId: { storeId: store.id, userId: owner.id } } });
    expect(member?.role).toBe("owner");
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).pendingOwnerEmail).toBeNull();
    expect(await prisma.verification.count({ where: { identifier: `store-claim:${store.id}` } })).toBe(0);

    signIn(owner);
    expect((await requireStoreAccess(store.slug, ["owner"])).role).toBe("owner");

    // A second invite to the same address finds the store already owned.
    await prisma.store.update({ where: { id: store.id }, data: { pendingOwnerEmail: stranger.email } });
    const again = await newClaimToken(store.id);
    expect(await redeemClaim(stranger, again)).toEqual({ ok: false, reason: "taken" });
    // And a store with no invite refuses everyone.
    await prisma.store.update({ where: { id: store.id }, data: { pendingOwnerEmail: null } });
    expect(await redeemClaim(stranger, again)).toEqual({ ok: false, reason: "wrong_email" });
  });
});

describe("lib/order: drop checkout", () => {
  let core: { id: string };
  let upcoming: { id: string };
  let flagged: { id: string };
  let live: { id: string };

  async function product(tag: string, data: Record<string, unknown>, variants: Array<[string, number]>) {
    const id = `sm-${tag}-${SUFFIX}`;
    productIds.push(id);
    return prisma.product.create({
      data: {
        id,
        name: `More ${tag}`,
        collection: "Test",
        cat: "core",
        price: 500,
        image: "/x.jpg",
        ...data,
        variants: { create: variants.map(([size, stock]) => ({ id: `${id}-${size}`, size, stock })) },
      },
    });
  }

  async function drop(tag: string, status: "upcoming" | "live", target: Date | null) {
    const id = `sm-drop-${tag}-${SUFFIX}`;
    dropIds.push(id);
    return prisma.drop.create({
      data: { id, n: "999", title: "Test drop", status, target, window: "-", pieces: "-", blurb: "-", image: "/x.jpg" },
    });
  }

  const payload = (items: Array<{ id: string; size: string; qty: number }>, delivery = "standard") =>
    ({
      contact: { email: "drop@example.test", phone: "0820000000" },
      ship: { first: "Ann", last: "Test", addr: "1 Road", city: "Jhb", code: "2001", province: "Gauteng" },
      delivery,
      items,
    }) as CheckoutPayload;

  async function placed(items: Array<{ id: string; size: string; qty: number }>, delivery = "standard") {
    const res = await createCheckout(payload(items, delivery));
    if (res.ok) orderIds.push(res.order.id);
    return res;
  }

  beforeAll(async () => {
    core = await product("core", {}, [["M", 5], ["S", 0]]);
    const soon = await drop("soon", "upcoming", new Date(Date.now() + 86_400_000));
    upcoming = await product("upcoming", { dropId: soon.id }, [["M", 5]]);
    flagged = await product("flagged", { soldOut: true }, [["M", 5]]);
    const now = await drop("now", "live", null);
    live = await product("live", { dropId: now.id, price: 800 }, [["L", 2]]);
  });

  it("makes unguessable SM- ids", () => {
    const ids = new Set(Array.from({ length: 100 }, generateOrderId));
    expect(ids.size).toBe(100);
    for (const id of ids) expect(id).toMatch(new RegExp(`^SM-[${ORDER_ID_ALPHABET}]{10}$`));
  });

  it("refuses unknown delivery, unknown products, and pieces that can't be bought", async () => {
    expect(await placed([{ id: core.id, size: "M", qty: 1 }], "drone")).toMatchObject({ ok: false, code: "VALIDATION", status: 400 });
    expect(await placed([{ id: `nope-${SUFFIX}`, size: "M", qty: 1 }])).toMatchObject({ ok: false, code: "NOT_FOUND", status: 404 });
    expect(await placed([{ id: upcoming.id, size: "M", qty: 1 }])).toMatchObject({ ok: false, code: "NOT_PURCHASABLE", status: 409 });
    expect(await placed([{ id: flagged.id, size: "M", qty: 1 }])).toMatchObject({ ok: false, code: "NOT_PURCHASABLE" });
  });

  it("explains missing sizes, sold-out sizes and short stock", async () => {
    const noSize = await placed([{ id: core.id, size: "XL", qty: 1 }]);
    expect(noSize).toMatchObject({ ok: false, code: "NOT_FOUND", status: 404 });
    if (!noSize.ok) expect(noSize.message).toMatch(/Size "XL" is not available/);
    const sold = await placed([{ id: core.id, size: "S", qty: 1 }]);
    expect(sold).toMatchObject({ ok: false, code: "SOLD_OUT", status: 409 });
    const short = await placed([{ id: core.id, size: "M", qty: 9 }]);
    expect(short).toMatchObject({ ok: false, code: "INSUFFICIENT_STOCK", status: 409 });
    if (!short.ok) expect(short.message).toMatch(/Only 5 left/);
  });

  it("prices from the catalogue, adds delivery and takes stock in one go", async () => {
    const res = await placed([{ id: core.id, size: "M", qty: 2 }, { id: live.id, size: "L", qty: 1 }], "express");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.order).toMatchObject({ subtotal: 1800, shipping: 180, total: 1980, status: "confirmed" });
    expect(res.order.contact).toEqual({ email: "drop@example.test", phone: "0820000000" });
    expect(res.order.items.map((i) => [i.productId, i.qty, i.price])).toEqual([
      [core.id, 2, 500],
      [live.id, 1, 800],
    ]);
    expect(res.order.delivery.id).toBe("express");
    expect((await prisma.variant.findUniqueOrThrow({ where: { id: `${core.id}-M` } })).stock).toBe(3);
    expect((await prisma.variant.findUniqueOrThrow({ where: { id: `${live.id}-L` } })).stock).toBe(1);
  });

  it("rolls back when a size sells out mid-checkout", async () => {
    const realTx = prisma.$transaction.bind(prisma) as (fn: unknown) => Promise<unknown>;
    // Someone else buys the last one between our stock check and the write.
    vi.spyOn(prisma, "$transaction").mockImplementationOnce((async (fn: unknown) => {
      await prisma.variant.update({ where: { id: `${live.id}-L` }, data: { stock: 0 } });
      return realTx(fn);
    }) as never);
    const before = await prisma.order.count({ where: { contactEmail: "drop@example.test" } });
    const res = await placed([{ id: core.id, size: "M", qty: 1 }, { id: live.id, size: "L", qty: 1 }]);
    expect(res).toMatchObject({ ok: false, code: "SOLD_OUT", status: 409, details: { productId: live.id, size: "L" } });
    // No partial order, and the other line's stock is untouched.
    expect(await prisma.order.count({ where: { contactEmail: "drop@example.test" } })).toBe(before);
    expect((await prisma.variant.findUniqueOrThrow({ where: { id: `${core.id}-M` } })).stock).toBe(3);
    if (!res.ok) expect(res.message).toBe('Size "L" sold out before the order could be confirmed.');
    // The spy only replaced one call; later calls reach the real client.
  });

  it("passes other database errors on", async () => {
    vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(new Error("db down"));
    await expect(createCheckout(payload([{ id: core.id, size: "M", qty: 1 }], "collect"))).rejects.toThrow("db down");
    // Nothing was taken.
    expect((await prisma.variant.findUniqueOrThrow({ where: { id: `${core.id}-M` } })).stock).toBe(3);
  });
});
