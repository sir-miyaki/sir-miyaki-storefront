// Owner dashboard: store creation, products, orders, settings, claim links
// and the access guards around them. Runs against the shared test DB; every
// row made here carries a random suffix and is removed in afterAll.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };

vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { prisma } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { newClaimToken, type Viewer } from "@/lib/platform";
import { TRIAL_DAYS } from "@/lib/plans";
import { centsToInput, parseRandToCents } from "@/lib/dashboard/forms";
import { createStore, defaultPlanId, listViewerStores, MAX_OWNED_STORES } from "@/lib/dashboard/stores";
import {
  createProduct,
  deleteProduct,
  getProduct,
  parseProduct,
  parseSizes,
  setProductActive,
  sizesToText,
  updateProduct,
} from "@/lib/dashboard/products";
import { fulfilOrder, getOrder, storeCounts } from "@/lib/dashboard/orders";
import { parseSettings, settingsView, updateSettings } from "@/lib/dashboard/settings";
import { claimStore, CLAIM_MESSAGES } from "@/lib/dashboard/claim";
import { shareLinks } from "@/lib/dashboard/share";
import { storeNav } from "@/lib/dashboard/nav";
import {
  cancelPlanAction,
  fulfilOrderAction,
  saveProductAction,
  saveSettingsAction,
} from "@/app/dashboard/actions";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const userIds: string[] = [];
const storeIds: string[] = [];

async function makeUser(tag: string, role = "member"): Promise<Viewer> {
  const id = `dash-${tag}-${SUFFIX}`;
  const email = `dash-${tag}-${SUFFIX}@example.test`;
  await prisma.user.create({ data: { id, email, name: `Dash ${tag}`, role } });
  userIds.push(id);
  return { id, email, name: `Dash ${tag}`, role: role === "kgosi_admin" ? "kgosi_admin" : "member" };
}

function signIn(v: Viewer | null) {
  session.current = v ? { user: { id: v.id, email: v.email, name: v.name, role: v.role } } : null;
}

function slug(tag: string) {
  return `dash-${tag}-${SUFFIX}`;
}

async function newStore(owner: Viewer, tag: string, plan = "starter") {
  const res = await createStore(owner, { name: `Dash ${tag}`, slug: slug(tag), kind: "Crafts", plan });
  if (!res.ok) throw new Error(`createStore failed: ${JSON.stringify(res)}`);
  const store = await prisma.store.findUniqueOrThrow({ where: { slug: res.slug }, include: { subscription: true } });
  storeIds.push(store.id);
  return store;
}

/** The digest Next puts on notFound()/redirect() errors. */
async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}

let owner: Viewer;
let other: Viewer;
let staff: Viewer;

beforeAll(async () => {
  owner = await makeUser("owner");
  other = await makeUser("other");
  staff = await makeUser("staff");
});

beforeEach(() => signIn(null));

afterAll(async () => {
  await prisma.verification.deleteMany({ where: { identifier: { in: storeIds.map((id) => `store-claim:${id}`) } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { slug: { startsWith: "dash-", endsWith: SUFFIX } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("price parsing", () => {
  it("accepts rand amounts and stores cents", () => {
    expect(parseRandToCents("250")).toBe(25000);
    expect(parseRandToCents("250.50")).toBe(25050);
    expect(parseRandToCents("250.5")).toBe(25050);
    expect(parseRandToCents("R 99.99")).toBe(9999);
    expect(parseRandToCents("0.07")).toBe(7);
  });
  it("rejects anything else", () => {
    for (const bad of ["", "-5", "12.345", "abc", "1e3", "250,50", "12.", ".5", "99999999"]) {
      expect(parseRandToCents(bad), bad).toBeNull();
    }
  });
  it("round-trips for input boxes", () => {
    expect(centsToInput(25000)).toBe("250");
    expect(centsToInput(25050)).toBe("250.50");
    expect(centsToInput(null)).toBe("");
  });
});

describe("create store", () => {
  it("validates name, slug, kind and plan", async () => {
    const res = await createStore(owner, { name: "", slug: "Bad Slug!", kind: "Cars", plan: "pro" });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(Object.keys(res.errors ?? {}).sort()).toEqual(["kind", "name", "plan", "slug"]);
  });

  it("refuses reserved slugs, including dashboard pages", async () => {
    for (const s of ["dashboard", "crm", "api", "claim", "new"]) {
      const res = await createStore(owner, { name: "X", slug: s, kind: "Other", plan: "starter" });
      expect(res.ok, s).toBe(false);
      if (!res.ok) expect(res.errors?.slug, s).toBeTruthy();
    }
  });

  it("creates store, owner membership and a pending_card plan with a 14-day trial", async () => {
    const before = Date.now();
    const store = await newStore(owner, "first", "middle");
    expect(store.kind).toBe("Crafts");
    const member = await prisma.storeMember.findUnique({ where: { storeId_userId: { storeId: store.id, userId: owner.id } } });
    expect(member?.role).toBe("owner");
    expect(store.subscription?.status).toBe("pending_card");
    expect(store.subscription?.plan).toBe("middle");
    expect(store.subscription?.amountCents).toBe(103500);
    const days = (store.subscription!.trialEndsAt!.getTime() - before) / 86_400_000;
    expect(days).toBeGreaterThan(TRIAL_DAYS - 0.01);
    expect(days).toBeLessThan(TRIAL_DAYS + 0.01);
    const listed = await listViewerStores(owner);
    expect(listed.some((s) => s.store.id === store.id && s.role === "owner")).toBe(true);
  });

  it("refuses a duplicate slug", async () => {
    const res = await createStore(other, { name: "Copy", slug: slug("first"), kind: "Other", plan: "starter" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors?.slug).toMatch(/taken/);
  });

  it(`caps owners at ${MAX_OWNED_STORES} stores`, async () => {
    await newStore(owner, "second");
    await newStore(owner, "third");
    const res = await createStore(owner, { name: "Fourth", slug: slug("fourth"), kind: "Other", plan: "starter" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/up to 3 stores/);
    expect(await prisma.store.findUnique({ where: { slug: slug("fourth") } })).toBeNull();
  });

  it("only pre-selects open plans", () => {
    expect(defaultPlanId("middle")).toBe("middle");
    expect(defaultPlanId("pro")).toBe("starter");
    expect(defaultPlanId("nope")).toBe("starter");
  });
});

describe("products", () => {
  const good = { name: "Clay mug", description: "Hand thrown", category: "Kitchen", price: "250.50", compareAt: "300", imageUrl: "https://img.example.test/mug.jpg", stock: "12", active: "on" };

  it("validates fields", () => {
    const res = parseProduct({ name: "", price: "abc", compareAt: "1", imageUrl: "http://x.test/a.png", stock: "-1", category: "x".repeat(61) });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(Object.keys(res.errors).sort()).toEqual(["category", "imageUrl", "name", "price", "stock"]);
    const cmp = parseProduct({ ...good, compareAt: "250.50" });
    expect(cmp.ok).toBe(false);
    if (!cmp.ok) expect(cmp.errors.compareAt).toBeTruthy();
    expect(parseProduct({ ...good, imageUrl: "javascript:alert(1)" }).ok).toBe(false);
    expect(parseProduct({ ...good, stock: "100001" }).ok).toBe(false);
  });

  it("creates with cents and a unique slug, scoped to the store", async () => {
    const store = await prisma.store.findUniqueOrThrow({ where: { slug: slug("first") }, include: { subscription: true } });
    const a = await createProduct(store, good);
    const b = await createProduct(store, good);
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    const pa = await getProduct(store.id, a.id);
    const pb = await getProduct(store.id, b.id);
    expect(pa?.priceCents).toBe(25050);
    expect(pa?.compareAtCents).toBe(30000);
    expect(pa?.slug).toBe("clay-mug");
    expect(pb?.slug).toBe("clay-mug-2");
  });

  it("refuses another store's product id on update, toggle and delete", async () => {
    const mine = await prisma.store.findUniqueOrThrow({ where: { slug: slug("first") }, include: { subscription: true } });
    const theirs = await newStore(other, "theirs");
    const created = await createProduct(theirs, good);
    if (!created.ok) throw new Error("setup");
    const upd = await updateProduct(mine, created.id, { ...good, name: "Hijacked" });
    expect(upd.ok).toBe(false);
    expect(await setProductActive(mine, created.id, false)).toBe(false);
    expect(await deleteProduct(mine, created.id)).toBe(false);
    expect(await getProduct(mine.id, created.id)).toBeNull();
    const still = await getProduct(theirs.id, created.id);
    expect(still?.name).toBe("Clay mug");
    expect(still?.active).toBe(true);

    // Same through the server action: signed in as owner of "first", posting
    // the other store's product id.
    signIn(owner);
    const form = new FormData();
    for (const [k, v] of Object.entries({ ...good, name: "Hijacked" })) form.set(k, v);
    const res = await saveProductAction(slug("first"), created.id, {}, form);
    expect(res.ok).toBe(false);
    expect((await getProduct(theirs.id, created.id))?.name).toBe("Clay mug");
  });

  it("updates own products and keeps the slug", async () => {
    const store = await prisma.store.findUniqueOrThrow({ where: { slug: slug("first") }, include: { subscription: true } });
    const created = await createProduct(store, { ...good, name: "Vase" });
    if (!created.ok) throw new Error("setup");
    const res = await updateProduct(store, created.id, { ...good, name: "Tall vase", price: "99", compareAt: "", active: "" });
    expect(res.ok).toBe(true);
    const p = await getProduct(store.id, created.id);
    expect(p).toMatchObject({ name: "Tall vase", priceCents: 9900, compareAtCents: null, active: false, slug: "vase" });
    expect(await deleteProduct(store, created.id)).toBe(true);
  });

  it("reads sizes with their own stock", () => {
    expect(parseSizes("")).toEqual({ ok: true, sizes: [] });
    expect(parseSizes(" S: 2\r\n\nM=0\n 32 / 34 : 5 ")).toEqual({
      ok: true,
      sizes: [
        { label: "S", stock: 2 },
        { label: "M", stock: 0 },
        { label: "32 / 34", stock: 5 },
      ],
    });
    expect(parseSizes("M")).toMatchObject({ ok: false, error: expect.stringContaining('like "M: 4"') });
    expect(parseSizes("M: -1")).toMatchObject({ ok: false });
    expect(parseSizes("<b>: 1")).toMatchObject({ ok: false, error: expect.stringContaining("letters, numbers") });
    expect(parseSizes("Extra extra large: 1")).toMatchObject({ ok: false });
    expect(parseSizes("M: 1\nm: 2")).toMatchObject({ ok: false, error: "m is listed twice." });
    expect(parseSizes("M: 999999")).toMatchObject({ ok: false, error: expect.stringContaining("Stock for M") });
    expect(parseSizes(Array.from({ length: 21 }, (_, i) => `S${i}: 1`).join("\n"))).toMatchObject({ ok: false, error: "Add up to 20 sizes." });
    expect(sizesToText([{ label: "S", stock: 2 }, { label: "M", stock: 0 }])).toBe("S: 2\nM: 0");
    expect(sizesToText([])).toBe("");
  });

  it("checks the second photo, more photos, label and sizes", () => {
    const ok = parseProduct({
      ...good,
      hoverImageUrl: "https://img.example.test/b.jpg",
      galleryUrls: "https://img.example.test/c.jpg\n\n https://img.example.test/d.jpg ",
      tag: "Limited",
      sizes: "S: 2\nM: 3",
      stock: "abc",
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.data).toMatchObject({
        hoverImageUrl: "https://img.example.test/b.jpg",
        galleryUrls: ["https://img.example.test/c.jpg", "https://img.example.test/d.jpg"],
        tag: "Limited",
        // With sizes, stock is their total and the stock box is not used.
        stock: 5,
        sizes: [
          { label: "S", stock: 2 },
          { label: "M", stock: 3 },
        ],
      });
    }
    const none = parseProduct(good);
    expect(none.ok && none.data).toMatchObject({ hoverImageUrl: null, galleryUrls: [], tag: "", sizes: [], stock: 12 });

    const bad = parseProduct({
      ...good,
      hoverImageUrl: "http://img.example.test/b.jpg",
      galleryUrls: "https://img.example.test/c.jpg\njavascript:alert(1)",
      tag: "<script>",
      sizes: "S",
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(Object.keys(bad.errors).sort()).toEqual(["galleryUrls", "hoverImageUrl", "sizes", "tag"]);
      expect(bad.errors.galleryUrls).toMatch(/^Each photo needs its own line/);
    }
    const many = parseProduct({ ...good, galleryUrls: Array.from({ length: 9 }, (_, i) => `https://img.example.test/${i}.jpg`).join("\n") });
    expect(!many.ok && many.errors.galleryUrls).toBe("Add up to 8 more photos.");
    const long = parseProduct({ ...good, tag: "x".repeat(21) });
    expect(!long.ok && long.errors.tag).toMatch(/under 20/);
    const tooMuch = parseProduct({ ...good, sizes: "S: 60000\nM: 60000" });
    expect(!tooMuch.ok && tooMuch.errors.sizes).toMatch(/add up to more than/);
  });

  it("saves sizes with the product and replaces them on update", async () => {
    const store = await prisma.store.findUniqueOrThrow({ where: { slug: slug("first") }, include: { subscription: true } });
    const created = await createProduct(store, { ...good, name: "Linen shirt", sizes: "M: 2\nS: 1", tag: "New", hoverImageUrl: "https://img.example.test/s2.jpg" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    let p = await getProduct(store.id, created.id);
    expect(p?.sizes).toEqual([
      { label: "M", stock: 2 },
      { label: "S", stock: 1 },
    ]);
    expect(p).toMatchObject({ stock: 3, tag: "New", hoverImageUrl: "https://img.example.test/s2.jpg", galleryUrls: [] });

    const upd = await updateProduct(store, created.id, { ...good, name: "Linen shirt", sizes: "L: 4" });
    expect(upd.ok).toBe(true);
    p = await getProduct(store.id, created.id);
    expect(p?.sizes).toEqual([{ label: "L", stock: 4 }]);
    expect(p?.stock).toBe(4);

    // Clearing the sizes makes it a product without sizes again.
    expect((await updateProduct(store, created.id, { ...good, name: "Linen shirt", sizes: "", stock: "9" })).ok).toBe(true);
    p = await getProduct(store.id, created.id);
    expect(p?.sizes).toEqual([]);
    expect(p?.stock).toBe(9);
    expect(await deleteProduct(store, created.id)).toBe(true);
    expect(await prisma.storeProductSize.count({ where: { productId: created.id } })).toBe(0);
  });

  it("enforces the plan's product limit", async () => {
    const store = await prisma.store.findUniqueOrThrow({ where: { slug: slug("second") }, include: { subscription: true } });
    await prisma.storeProduct.createMany({
      data: Array.from({ length: 150 }, (_, i) => ({ storeId: store.id, slug: `bulk-${i}`, name: `Bulk ${i}`, priceCents: 1000 })),
    });
    const res = await createProduct(store, good);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/up to 150 products/);
    expect(await prisma.storeProduct.count({ where: { storeId: store.id } })).toBe(150);
  });
});

describe("orders", () => {
  let mineId: string;
  let theirsId: string;
  const ref = (t: string) => `KG-${t}${SUFFIX}`.toUpperCase();

  beforeAll(async () => {
    mineId = (await prisma.store.findUniqueOrThrow({ where: { slug: slug("first") } })).id;
    theirsId = (await prisma.store.findUniqueOrThrow({ where: { slug: slug("theirs") } })).id;
    const base = { email: "shopper@example.test", name: "Shopper", subtotalCents: 1000, totalCents: 1000 };
    await prisma.storeOrder.createMany({
      data: [
        { ...base, reference: ref("P"), storeId: mineId, status: "paid", payfastPaymentId: "123" },
        { ...base, reference: ref("U"), storeId: mineId, status: "pending_payment" },
        { ...base, reference: ref("T"), storeId: theirsId, status: "paid" },
      ],
    });
  });

  it("fulfils only paid orders of its own store", async () => {
    expect(await fulfilOrder(mineId, ref("U"))).toBe(false);
    expect(await fulfilOrder(mineId, ref("T"))).toBe(false);
    expect((await prisma.storeOrder.findUnique({ where: { reference: ref("T") } }))?.status).toBe("paid");
    expect(await fulfilOrder(mineId, ref("P"))).toBe(true);
    expect(await fulfilOrder(mineId, ref("P"))).toBe(false);
    expect((await getOrder(mineId, ref("P")))?.status).toBe("fulfilled");
  });

  it("never shows another store's order", async () => {
    expect(await getOrder(mineId, ref("T"))).toBeNull();
    expect(await getOrder(mineId, "bad ref'")).toBeNull();
    const counts = await storeCounts(mineId);
    expect(counts.paidOrders).toBe(1);
  });

  it("refuses the fulfil action from another store's owner", async () => {
    signIn(owner);
    // Owner of "first" names the other store's slug: 404, nothing changes.
    expect(await nextError(fulfilOrderAction(slug("theirs"), ref("T")))).toMatch(/404/);
    expect((await prisma.storeOrder.findUnique({ where: { reference: ref("T") } }))?.status).toBe("paid");
  });
});

describe("settings", () => {
  const base = {
    name: "Dash first",
    tagline: "Hand made",
    about: "",
    kind: "Home",
    colorPrimary: "#1F4D3A",
    colorAccent: "#B8954F",
    colorBackground: "#F3EEE4",
    fontPairing: "modern",
    logoUrl: "",
    contactEmail: "Hello@Example.test",
    whatsapp: "+27 82 123 4567",
    instagram: "@my.store",
    facebook: "https://www.facebook.com/mystore",
    delivery: "80",
    payfastMerchantId: "10000100",
    payfastMerchantKey: "46f0cd694581a",
    payfastPassphrase: "",
  };

  it("validates every field", () => {
    const res = parseSettings(
      {
        ...base,
        name: "",
        tagline: "x".repeat(141),
        kind: "Cars",
        colorPrimary: "red",
        fontPairing: "comic",
        logoUrl: "http://x.test/logo.png",
        contactEmail: "nope",
        whatsapp: "call me",
        instagram: "has space",
        facebook: "https://evil.test/page",
        delivery: "-1",
        payfastMerchantId: "12ab",
        payfastMerchantKey: "key with space",
      },
      false,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(Object.keys(res.errors).sort()).toEqual(
        ["colorPrimary", "contactEmail", "delivery", "facebook", "fontPairing", "instagram", "kind", "logoUrl", "name", "payfastMerchantId", "payfastMerchantKey", "tagline", "whatsapp"].sort(),
      );
    }
    const half = parseSettings({ ...base, payfastMerchantKey: "" }, false);
    expect(half.ok).toBe(false);
  });

  it("encrypts the passphrase, keeps it when blank, clears on request, never shows it", async () => {
    const store = await prisma.store.findUniqueOrThrow({ where: { slug: slug("first") } });
    expect((await updateSettings(store, { ...base, payfastPassphrase: "  my secret phrase " })).ok).toBe(true);
    let row = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(row.payfastPassphrase).toBeTruthy();
    expect(row.payfastPassphrase).not.toContain("my secret phrase");
    expect(decryptSecret(row.payfastPassphrase)).toBe("my secret phrase");
    expect(row).toMatchObject({ instagram: "my.store", contactEmail: "hello@example.test", deliveryCents: 8000, fontPairing: "modern" });

    const view = settingsView(row);
    expect(JSON.stringify(view)).not.toContain(row.payfastPassphrase!);
    expect(view).not.toHaveProperty("payfastPassphrase");
    expect(view.hasPassphrase).toBe(true);

    const sealed = row.payfastPassphrase;
    expect((await updateSettings(store, { ...base, payfastPassphrase: "" })).ok).toBe(true);
    row = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(row.payfastPassphrase).toBe(sealed);

    const failed = await updateSettings(store, { ...base, name: "", payfastPassphrase: "another" });
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.values).not.toHaveProperty("payfastPassphrase");

    expect((await updateSettings(store, { ...base, clearPassphrase: "on" })).ok).toBe(true);
    row = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(row.payfastPassphrase).toBeNull();
  });

  it("only lets a sandbox site turn on Kgosi's test account", () => {
    const live = parseSettings({ ...base, usePlatformSandbox: "on" }, false);
    const test = parseSettings({ ...base, usePlatformSandbox: "on" }, true);
    expect(live.ok && live.data.usePlatformSandbox).toBe(false);
    expect(test.ok && test.data.usePlatformSandbox).toBe(true);
  });

  it("keeps staff and other owners out of owner-only actions", async () => {
    const store = await prisma.store.findUniqueOrThrow({ where: { slug: slug("first") } });
    await prisma.storeMember.create({ data: { storeId: store.id, userId: staff.id, role: "staff" } });
    const form = new FormData();
    for (const [k, v] of Object.entries({ ...base, name: "Staff rename" })) form.set(k, v);

    signIn(staff);
    expect(await nextError(saveSettingsAction(slug("first"), {}, form))).toMatch(/404/);
    expect(await nextError(cancelPlanAction(slug("first"), new FormData()))).toMatch(/404/);
    signIn(other);
    expect(await nextError(saveSettingsAction(slug("first"), {}, form))).toMatch(/404/);
    signIn(null);
    expect(await nextError(saveSettingsAction(slug("first"), {}, form))).toMatch(/REDIRECT/);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).name).toBe("Dash first");

    // Staff may still manage products.
    signIn(staff);
    const pf = new FormData();
    for (const [k, v] of Object.entries({ name: "Staff item", price: "10", stock: "1", active: "on" })) pf.set(k, v);
    expect(await nextError(saveProductAction(slug("first"), null, {}, pf))).toMatch(/REDIRECT/);
    expect(await prisma.storeProduct.count({ where: { storeId: store.id, name: "Staff item" } })).toBe(1);

    expect(storeNav("x", "staff").map((l) => l.label)).not.toContain("Billing");
    expect(storeNav("x", "owner").map((l) => l.label)).toContain("Settings");
  });

  it("cancel needs the confirm box, then cancels", async () => {
    const store = await prisma.store.findUniqueOrThrow({ where: { slug: slug("third") } });
    signIn(owner);
    expect(await nextError(cancelPlanAction(slug("third"), new FormData()))).toMatch(/REDIRECT/);
    expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: store.id } })).status).toBe("pending_card");
    const form = new FormData();
    form.set("confirm", "on");
    expect(await nextError(cancelPlanAction(slug("third"), form))).toMatch(/cancelled=1/);
    const sub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: store.id } });
    expect(sub.status).toBe("cancelled");
    expect(sub.cancelledBy).toBe(owner.id);
  });
});

describe("share links", () => {
  it("builds encoded WhatsApp and Facebook links", () => {
    const l = shareLinks("Mugs & more", "mugs");
    expect(l.url).toMatch(/\/mugs$/);
    expect(l.whatsapp.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(l.whatsapp.split("text=")[1])).toContain(l.url);
    expect(l.whatsapp).not.toContain("&");
    expect(l.facebook).toBe(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(l.url)}`);
  });
});

describe("claim links", () => {
  async function pendingStore(tag: string, email: string) {
    const s = await prisma.store.create({ data: { slug: slug(tag), name: `Dash ${tag}`, pendingOwnerEmail: email } });
    storeIds.push(s.id);
    return s;
  }

  it("rejects junk, wrong email, expiry; then hands the store over once", async () => {
    const claimer = await makeUser("claimer");
    const s = await pendingStore("claimed", claimer.email.toUpperCase());
    const token = await newClaimToken(s.id);

    expect(await claimStore(claimer, "")).toEqual({ ok: false, reason: "invalid" });
    expect(await claimStore(claimer, "x".repeat(300))).toEqual({ ok: false, reason: "invalid" });
    expect(await claimStore(claimer, `${s.id}.wrongtoken`)).toEqual({ ok: false, reason: "invalid" });
    expect(await claimStore(other, token)).toEqual({ ok: false, reason: "wrong_email" });
    expect(CLAIM_MESSAGES.wrong_email).toMatch(/made for a different email address/);

    await prisma.verification.updateMany({ where: { identifier: `store-claim:${s.id}` }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await claimStore(claimer, token)).toEqual({ ok: false, reason: "expired" });
    await prisma.verification.updateMany({ where: { identifier: `store-claim:${s.id}` }, data: { expiresAt: new Date(Date.now() + 60_000) } });

    expect(await claimStore(claimer, token)).toEqual({ ok: true, slug: s.slug });
    const m = await prisma.storeMember.findUnique({ where: { storeId_userId: { storeId: s.id, userId: claimer.id } } });
    expect(m?.role).toBe("owner");
    expect(await claimStore(claimer, token)).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses a store that already has an owner", async () => {
    const s = await pendingStore("owned", other.email);
    await prisma.storeMember.create({ data: { storeId: s.id, userId: owner.id, role: "owner" } });
    const token = await newClaimToken(s.id);
    expect(await claimStore(other, token)).toEqual({ ok: false, reason: "taken" });
  });
});
