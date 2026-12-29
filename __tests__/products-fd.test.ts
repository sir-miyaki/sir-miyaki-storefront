// Build step 5, part 1: the owner's Products screens against the test
// database. The photo checks and the photo routes (uploads checked the way
// the Look logo's are), the drawn form's save (FD-form, FD-missing, FD-edit),
// its actions and who may use them, and EM-owner-stock.
import { Prisma } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { prisma } from "@/lib/db";
import type { Viewer } from "@/lib/platform";
import { publicUrl } from "@/lib/secret";
import { resetRateLimits } from "@/lib/rate-limit";
import { isJpeg, isWebp, photoIdOf, photoPath, photoType, PHOTO_MAX_BYTES } from "@/lib/dashboard/photo-check";
import { cleanUnsavedPhotos, dropUnusedPhotos, ownPhotoIds, PHOTO_CLEANUP_EVERY_MS, readPhoto, savePhoto, UNSAVED_PHOTO_MS } from "@/lib/dashboard/product-photos";
import { photoList, saveDrawnProduct } from "@/lib/dashboard/product-form";
import { fixCount, priceInput, productCount, savedShowing, showingLine, wasPrice, deleteTitle } from "@/lib/dashboard/product-words";
import { LOW_STOCK, OWNER_STOCK_EMAIL_ON, STOCK_EMAIL_FOOTER, ownerStockEmail, queueStockEmail, sastDay, stockAfterOrder, stockLabel } from "@/lib/dashboard/stock-email";
import { markOrderPaid } from "@/lib/shop/paid";
import { deleteProductAction, saveProductAction, setProductActiveAction } from "@/app/dashboard/actions";
import { deleteProduct } from "@/lib/dashboard/products";
import { POST as postPhoto } from "@/app/dashboard/[slug]/products/photos/route";
import { GET as getPhoto } from "@/app/api/product-photos/[id]/route";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const userIds: string[] = [];
const storeIds: string[] = [];

async function makeUser(tag: string): Promise<Viewer> {
  const id = `pfd-${tag}-${SUFFIX}`;
  const email = `pfd-${tag}-${SUFFIX}@example.test`;
  await prisma.user.create({ data: { id, email, name: `Amahle ${tag}` } });
  userIds.push(id);
  return { id, email, name: `Amahle ${tag}`, role: "member" };
}
function signIn(v: Viewer | null) {
  session.current = v ? { user: { id: v.id, email: v.email, name: v.name, role: v.role } } : null;
}
const slug = (tag: string) => `pfd-${tag}-${SUFFIX}`;
async function makeStore(tag: string, owner: Viewer, opts: { staff?: Viewer; status?: string; plan?: string } = {}) {
  const store = await prisma.store.create({
    data: {
      slug: slug(tag),
      name: `Store ${tag}`,
      status: opts.status ?? "open",
      members: { create: [{ userId: owner.id, role: "owner" }, ...(opts.staff ? [{ userId: opts.staff.id, role: "staff" }] : [])] },
      subscription: { create: { plan: opts.plan ?? "middle", status: "active", amountCents: 103500, trialEndsAt: null } },
    },
    include: { subscription: true },
  });
  storeIds.push(store.id);
  return store;
}
async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}
function formOf(values: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}

// Smallest files of each kind the checks accept.
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xc0, 0, 17, 8, 0, 1, 0, 1]);
const ascii = (t: string) => [...t].map((c) => c.charCodeAt(0));
const WEBP = new Uint8Array([...ascii("RIFF"), 30, 0, 0, 0, ...ascii("WEBP"), ...ascii("VP8 "), 0, 0, 0, 0]);
const HTML = new TextEncoder().encode("<html><script>alert(1)</script></html>");

function upload(s: string, body: Uint8Array | null, opts: { origin?: string | null; site?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/octet-stream" };
  const origin = opts.origin === undefined ? publicUrl() : opts.origin;
  if (origin) headers.origin = origin;
  if (opts.site) headers["sec-fetch-site"] = opts.site;
  return postPhoto(new Request(`http://localhost/dashboard/${s}/products/photos`, { method: "POST", headers, body: body as BodyInit | null }), {
    params: Promise.resolve({ slug: s }),
  });
}
const fetchPhoto = (id: string, dest?: string) =>
  getPhoto(new Request(`http://localhost/api/product-photos/${id}`, { headers: dest ? { "sec-fetch-dest": dest } : {} }), { params: Promise.resolve({ id }) });

let owner: Viewer;
let staff: Viewer;
let other: Viewer;

beforeAll(async () => {
  owner = await makeUser("owner");
  staff = await makeUser("staff");
  other = await makeUser("other");
});
beforeEach(() => signIn(null));
afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.RATE_LIMIT;
  resetRateLimits();
});
afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("photo checks (FD-form: JPG, PNG or WebP)", () => {
  it("knows each kind by its bytes and refuses anything else", () => {
    expect(photoType(JPG)).toBe("image/jpeg");
    expect(photoType(PNG)).toBe("image/png");
    expect(photoType(WEBP)).toBe("image/webp");
    expect(photoType(HTML)).toBeNull();
    expect(photoType(new Uint8Array())).toBeNull();
    expect(photoType(new Uint8Array(PHOTO_MAX_BYTES))).toBeNull();
    // A bare JPG start with no frame marker, or only a DHT marker, isn't a photo.
    expect(isJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xc4, 0]))).toBe(false);
    expect(isJpeg(new Uint8Array([0xff, 0xd8]))).toBe(false);
    expect(isJpeg(new Uint8Array([0xff, 0xd8, 0xfe, 0xc0]))).toBe(false);
    expect(isWebp(new Uint8Array([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP"), ...ascii("ABCD")]))).toBe(false);
    expect(isWebp(new Uint8Array([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP"), ...ascii("VP8L")]))).toBe(true);
    expect(isWebp(new Uint8Array([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP"), ...ascii("VP8X")]))).toBe(true);
    expect(isWebp(new Uint8Array(8))).toBe(false);
  });

  it("reads our own photo addresses only", () => {
    expect(photoPath("abc123")).toBe("/api/product-photos/abc123");
    expect(photoIdOf("/api/product-photos/abc123")).toBe("abc123");
    expect(photoIdOf("/api/product-photos/ABC")).toBeNull();
    expect(photoIdOf("https://evil.test/api/product-photos/abc")).toBeNull();
    expect(photoIdOf("/api/product-photos/abc/../x")).toBeNull();
  });
});

describe("the drawn words", () => {
  it("counts and names as drawn", () => {
    expect(productCount(1)).toBe("1 product");
    expect(productCount(3)).toBe("3 products");
    expect(fixCount(2)).toBe("2 things to fix before saving");
    expect(fixCount(1)).toBe("1 thing to fix before saving");
    expect(savedShowing("Heavyweight tee")).toBe("Heavyweight tee saved and showing in your store");
    expect(wasPrice("R380")).toBe("Was R380.");
    expect(showingLine(24)).toBe("Showing in your store · 24 in stock");
    expect(deleteTitle("Heavyweight tee")).toBe("Delete Heavyweight tee?");
    expect(priceInput(38000)).toBe("R380");
    expect(priceInput(250050)).toBe("R2500.50");
  });
});

describe("POST /dashboard/<slug>/products/photos", () => {
  it("keeps a checked photo for the store's owner and staff, and serves it to <img> only", async () => {
    const store = await makeStore("up", owner, { staff });
    signIn(owner);
    const res = await upload(store.slug, JPG);
    expect(res.status).toBe(200);
    const { url } = (await res.json()) as { url: string };
    const id = photoIdOf(url)!;
    expect(id).toBeTruthy();
    signIn(staff);
    expect((await upload(store.slug, WEBP)).status).toBe(200);
    const got = await fetchPhoto(id, "image");
    expect(got.status).toBe(200);
    expect(got.headers.get("content-type")).toBe("image/jpeg");
    expect(got.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(JPG);
    expect((await fetchPhoto(id)).status).toBe(200);
    expect((await fetchPhoto(id, "document")).status).toBe(404);
    expect((await fetchPhoto("BAD ID")).status).toBe(404);
    expect((await fetchPhoto("nosuchphoto")).status).toBe(404);
    // A store on hold has its photos hidden from shoppers, but its own
    // signed-in owner and staff still see them, never from a shared cache.
    await prisma.store.update({ where: { id: store.id }, data: { status: "on_hold" } });
    const team = await fetchPhoto(id, "image");
    expect(team.status).toBe(200);
    expect(team.headers.get("cache-control")).toBe("private, no-store");
    signIn(owner);
    expect((await fetchPhoto(id, "image")).status).toBe(200);
    signIn(other);
    expect((await fetchPhoto(id, "image")).status).toBe(404);
    signIn(null);
    expect((await fetchPhoto(id, "image")).status).toBe(404);
    expect(got.headers.get("cache-control")).toContain("public");
  });

  it("cleans up photos never saved after a day, and photos taken off a product", async () => {
    const store = await makeStore("clean", owner);
    const keep = await savePhoto(store.id, PNG);
    const stale = await savePhoto(store.id, PNG);
    const fresh = await savePhoto(store.id, PNG);
    const dropped = await savePhoto(store.id, PNG);
    const shared = await savePhoto(store.id, PNG);
    if (!keep.ok || !stale.ok || !fresh.ok || !dropped.ok || !shared.ok) throw new Error("not saved");
    const old = new Date(Date.now() - UNSAVED_PHOTO_MS - 60_000);
    await prisma.storeProductPhoto.updateMany({ where: { id: { in: [keep.url, stale.url, dropped.url, shared.url].map((u) => photoIdOf(u)!) } }, data: { createdAt: old } });
    const added = await saveDrawnProduct(store, null, { name: "Tee", price: "10", photos: [keep.url, dropped.url, shared.url].join("\n") });
    if (!added.ok) throw new Error("not saved");
    await prisma.storeProduct.create({ data: { storeId: store.id, slug: "other", name: "Other", priceCents: 100, hoverImageUrl: shared.url } });
    // On save: the day-old upload never saved goes; the fresh one stays.
    const left = async () => new Set((await prisma.storeProductPhoto.findMany({ where: { storeId: store.id }, select: { id: true } })).map((p) => p.id));
    expect(await left()).toEqual(new Set([keep, fresh, dropped, shared].map((p) => photoIdOf(p.url)!)));
    // Taken off on save: goes at once, unless another product shows it.
    expect((await saveDrawnProduct(store, added.id, { name: "Tee", price: "10", photos: keep.url })).ok).toBe(true);
    expect(await left()).toEqual(new Set([keep, fresh, shared].map((p) => photoIdOf(p.url)!)));
    // The interval's sweep: the fresh one goes once it is a day old.
    expect(await cleanUnsavedPhotos(new Date(Date.now() + UNSAVED_PHOTO_MS + 60_000))).toBeGreaterThanOrEqual(1);
    expect(await left()).toEqual(new Set([keep, shared].map((p) => photoIdOf(p.url)!)));
    expect(await dropUnusedPhotos(store.id, [null, "https://img.example.test/a.jpg"])).toBe(0);
    expect(await dropUnusedPhotos(store.id, [shared.url])).toBe(0);
    // Deleting the product takes its photos with it.
    expect(await deleteProduct(store, added.id)).toBe(true);
    expect(await left()).toEqual(new Set([photoIdOf(shared.url)!]));
    expect(await deleteProduct(store, added.id)).toBe(false);
  });

  it("runs the photo sweep from the server's start, never in tests", async () => {
    const spy = vi.spyOn(globalThis, "setInterval");
    await (await import("@/instrumentation")).register();
    expect(spy).not.toHaveBeenCalled();
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("VITEST", "");
    vi.stubEnv("NODE_ENV", "production");
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(prisma.storeProductPhoto, "findMany").mockRejectedValue(new Error("db down"));
    await (await import("@/instrumentation")).register();
    expect(spy).toHaveBeenCalledWith(expect.any(Function), PHOTO_CLEANUP_EVERY_MS);
    await new Promise((r) => setTimeout(r, 20));
    expect(err).toHaveBeenCalledWith("product photos: cleanup skipped:", "Error");
    vi.spyOn(prisma.storeProductPhoto, "findMany").mockRejectedValue("odd");
    // Other jobs start intervals at the server's start too (the unpaid-plan holds): run the photo sweep's.
    const sweep = spy.mock.calls.find((c) => c[1] === PHOTO_CLEANUP_EVERY_MS);
    (sweep?.[0] as () => void)();
    await new Promise((r) => setTimeout(r, 20));
    expect(err).toHaveBeenCalledWith("product photos: cleanup skipped:", "error");
    for (const r of spy.mock.results) clearInterval(r.value as ReturnType<typeof setInterval>);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("refuses anything that isn't a JPG, PNG or WebP under 5 MB", async () => {
    const store = await makeStore("up-bad", owner);
    signIn(owner);
    expect((await upload(store.slug, HTML)).status).toBe(400);
    expect((await upload(store.slug, new Uint8Array())).status).toBe(400);
    expect((await upload(store.slug, new Uint8Array(PHOTO_MAX_BYTES))).status).toBe(413);
    expect(await prisma.storeProductPhoto.count({ where: { storeId: store.id } })).toBe(0);
  });

  it("keeps everyone else out", async () => {
    const store = await makeStore("up-guard", owner);
    expect((await upload(store.slug, PNG)).status).toBe(404);
    signIn(other);
    expect((await upload(store.slug, PNG)).status).toBe(404);
    signIn(owner);
    expect((await upload("Not A Slug", PNG)).status).toBe(404);
    expect((await upload(`nope-${SUFFIX}`, PNG)).status).toBe(404);
    expect((await upload(store.slug, PNG, { origin: null })).status).toBe(403);
    expect((await upload(store.slug, PNG, { origin: "https://evil.test" })).status).toBe(403);
    expect((await upload(store.slug, PNG, { site: "cross-site" })).status).toBe(403);
    const setup = await makeStore("up-setup", owner, { status: "setup" });
    expect((await upload(setup.slug, PNG)).status).toBe(404);
  });

  it("limits uploads per store", async () => {
    process.env.RATE_LIMIT = "on";
    const store = await makeStore("up-rate", owner);
    signIn(owner);
    let last = 0;
    for (let i = 0; i < 61; i++) last = (await upload(store.slug, PNG)).status;
    expect(last).toBe(429);
  });

  it("only knows a store's own photos", async () => {
    const mine = await makeStore("own-a", owner);
    const theirs = await makeStore("own-b", other);
    const a = await savePhoto(mine.id, PNG);
    const b = await savePhoto(theirs.id, PNG);
    expect(await savePhoto(mine.id, HTML)).toEqual({ ok: false });
    if (!a.ok || !b.ok) throw new Error("not saved");
    const ids = await ownPhotoIds(mine.id, [photoIdOf(a.url)!, photoIdOf(b.url)!]);
    expect([...ids]).toEqual([photoIdOf(a.url)]);
    expect(await ownPhotoIds(mine.id, [])).toEqual(new Set());
    expect((await readPhoto(photoIdOf(a.url)!))?.mime).toBe("image/png");
    expect(await readPhoto("missing")).toBeNull();
  });
});

describe("the drawn form's save", () => {
  it("reads the photo list", () => {
    expect(photoList({ photos: " a \n\n b " })).toEqual(["a", "b"]);
  });

  it("adds a product with photos, sizes and stock (FD-uploading, then FD-saved)", async () => {
    const store = await makeStore("add", owner);
    const theirs = await makeStore("add-theirs", other);
    const mine = await savePhoto(store.id, JPG);
    const foreign = await savePhoto(theirs.id, JPG);
    if (!mine.ok || !foreign.ok) throw new Error("not saved");
    const res = await saveDrawnProduct(store, null, {
      name: "Heavyweight tee",
      description: "Boxy fit, 280 g cotton. Washes well.",
      price: "R380",
      stock: "",
      sizes: "S: 6\nM: 8\nL: 6\nXL: 4",
      active: "on",
      photos: [mine.url, foreign.url, "https://img.example.test/a.jpg", "javascript:alert(1)"].join("\n"),
    });
    if (!res.ok) throw new Error(JSON.stringify(res));
    const p = await prisma.storeProduct.findUniqueOrThrow({ where: { id: res.id }, include: { sizes: { orderBy: { sortOrder: "asc" } } } });
    expect(p).toMatchObject({ name: "Heavyweight tee", priceCents: 38000, stock: 24, active: true, imageUrl: mine.url, galleryUrls: [] });
    // FD-form-sizes: each size keeps its own stock, and Stock is their total.
    expect(p.sizes.map((z) => [z.label, z.stock])).toEqual([["S", 6], ["M", 8], ["L", 6], ["XL", 4]]);
  });

  it("FD-missing: names what is wrong in the drawn words, saving nothing", async () => {
    const store = await makeStore("missing", owner);
    const res = await saveDrawnProduct(store, null, { name: "", price: "", stock: "2" });
    expect(res).toMatchObject({
      ok: false,
      errors: { name: "Add a name so shoppers know what this is.", price: "Add a price in rand, like 380." },
      values: { name: "", price: "", stock: "2", active: "" },
    });
    const long = await saveDrawnProduct(store, null, { name: "x".repeat(121), description: "d".repeat(4001), price: "abc", stock: "lots" });
    expect(long).toMatchObject({
      ok: false,
      errors: { name: "Make this shorter.", description: "Make this shorter.", price: "Use numbers only, like 380.", stock: expect.stringContaining("whole number") },
    });
    const low = await saveDrawnProduct(store, null, { name: "Tee", price: "0.5" });
    expect(low).toMatchObject({ ok: false, errors: { price: "The price must be at least R1." } });
    // A wrong size list stops the save and the other fields are still checked.
    const sizes = await saveDrawnProduct(store, null, { name: "", price: "10", sizes: "S: 1\nS: 2" });
    expect(sizes).toMatchObject({ ok: false, errors: { sizes: "S is listed twice.", name: "Add a name so shoppers know what this is." } });
    const sizesOnly = await saveDrawnProduct(store, null, { name: "Tee", price: "10", sizes: "S: lots" });
    expect(sizesOnly).toMatchObject({ ok: false, errors: { sizes: expect.stringContaining("Check") } });
    expect(await prisma.storeProduct.count({ where: { storeId: store.id } })).toBe(0);
  });

  it("FD-edit: keeps what the form doesn't show and the sizes' own stock", async () => {
    const store = await makeStore("edit", owner);
    const prod = await prisma.storeProduct.create({
      data: {
        storeId: store.id,
        slug: "tee",
        name: "Tee",
        category: "Tees",
        tag: "New",
        priceCents: 38000,
        compareAtCents: 45000,
        imageUrl: "https://img.example.test/1.jpg",
        hoverImageUrl: "https://img.example.test/h.jpg",
        galleryUrls: ["https://img.example.test/2.jpg"],
        stock: 10,
        sizes: { create: [{ label: "S", stock: 1, sortOrder: 0 }, { label: "M", stock: 9, sortOrder: 1 }] },
      },
    });
    const res = await saveDrawnProduct(store, prod.id, {
      name: "Tee",
      price: "R350",
      sizes: "S: 1\nM: 9",
      active: "on",
      photos: "https://img.example.test/2.jpg\nhttps://img.example.test/1.jpg\nhttps://img.example.test/new.jpg",
    });
    expect(res.ok).toBe(true);
    const p = await prisma.storeProduct.findUniqueOrThrow({ where: { id: prod.id }, include: { sizes: { orderBy: { sortOrder: "asc" } } } });
    expect(p).toMatchObject({
      priceCents: 35000,
      compareAtCents: 45000,
      category: "Tees",
      tag: "New",
      hoverImageUrl: "https://img.example.test/h.jpg",
      imageUrl: "https://img.example.test/2.jpg",
      galleryUrls: ["https://img.example.test/1.jpg"],
    });
    expect(p.sizes.map((z) => z.stock)).toEqual([1, 9]);
    // Per-size stock is the owner's to change now (approved 28 Dec): each size's own amount is kept.
    expect(await saveDrawnProduct(store, prod.id, { name: "Tee", price: "R350", sizes: "S: 0\nM: 12\nXL: 3", active: "on" })).toMatchObject({ ok: true });
    const changed = await prisma.storeProduct.findUniqueOrThrow({ where: { id: prod.id }, include: { sizes: { orderBy: { sortOrder: "asc" } } } });
    expect(changed.stock).toBe(15);
    expect(changed.sizes.map((z) => [z.label, z.stock])).toEqual([["S", 0], ["M", 12], ["XL", 3]]);
    // A price at or above the was-price ends the sale; no sizes means one stock.
    await saveDrawnProduct(store, prod.id, { name: "Tee", price: "500", stock: "4", sizes: "" });
    expect(await prisma.storeProduct.findUniqueOrThrow({ where: { id: prod.id }, include: { sizes: true } })).toMatchObject({
      compareAtCents: null,
      stock: 4,
      active: false,
      sizes: [],
      imageUrl: null,
    });
  });

  it("an order taking stock while the edit form is open is never undone by the save", async () => {
    const store = await makeStore("race", owner);
    const prod = await prisma.storeProduct.create({
      data: {
        storeId: store.id, slug: "tee", name: "Tee", priceCents: 10000, stock: 12,
        sizes: { create: [{ label: "S", stock: 2, sortOrder: 0 }, { label: "M", stock: 5, sortOrder: 1 }, { label: "L", stock: 5, sortOrder: 2 }] },
      },
    });
    const loaded = { sizesBase: "S: 2\nM: 5\nL: 5", stockBase: "12" };
    // The form opens; then a shopper pays for 2 S and 1 M.
    const order = await prisma.storeOrder.create({ data: { reference: `KG-${SUFFIX}R`, storeId: store.id, email: "s@example.test", name: "S", subtotalCents: 1, totalCents: 1 } });
    expect(await markOrderPaid({ id: order.id, storeId: store.id, lines: [{ productId: prod.id, size: "S", qty: 2 }, { productId: prod.id, size: "M", qty: 1 }] }, {})).toBe(true);
    // The owner changes only L, and saves the form as it loaded.
    expect(await saveDrawnProduct(store, prod.id, { name: "Tee", price: "100", active: "on", sizes: "S: 2\nM: 5\nL: 8", ...loaded })).toMatchObject({ ok: true });
    const after = await prisma.storeProduct.findUniqueOrThrow({ where: { id: prod.id }, include: { sizes: { orderBy: { sortOrder: "asc" } } } });
    // S stays sold out (not brought back), M keeps the order's take, L takes the owner's number.
    expect(after.sizes.map((z) => [z.label, z.stock])).toEqual([["S", 0], ["M", 4], ["L", 8]]);
    expect(after.stock).toBe(12);

    // A size the owner explicitly changed takes their number even though an order moved it.
    await prisma.storeProductSize.updateMany({ where: { productId: prod.id, label: "M" }, data: { stock: 3 } });
    expect(await saveDrawnProduct(store, prod.id, { name: "Tee", price: "100", active: "on", sizes: "S: 0\nM: 10\nL: 8", sizesBase: "S: 0\nM: 4\nL: 8", stockBase: "12" })).toMatchObject({ ok: true });
    const explicit = await prisma.storeProduct.findUniqueOrThrow({ where: { id: prod.id }, include: { sizes: { orderBy: { sortOrder: "asc" } } } });
    expect(explicit.sizes.map((z) => [z.label, z.stock])).toEqual([["S", 0], ["M", 10], ["L", 8]]);
    expect(explicit.stock).toBe(18);

    // Unticking a size drops it; a size taken off elsewhere stays gone; one added elsewhere stays.
    await prisma.storeProductSize.deleteMany({ where: { productId: prod.id, label: "L" } });
    await prisma.storeProductSize.create({ data: { productId: prod.id, label: "XL", stock: 2, sortOrder: 9 } });
    expect(await saveDrawnProduct(store, prod.id, { name: "Tee", price: "100", active: "on", sizes: "M: 10\nL: 8", sizesBase: "S: 0\nM: 10\nL: 8", stockBase: "18" })).toMatchObject({ ok: true });
    const tidy = await prisma.storeProduct.findUniqueOrThrow({ where: { id: prod.id }, include: { sizes: { orderBy: { sortOrder: "asc" } } } });
    expect(tidy.sizes.map((z) => [z.label, z.stock])).toEqual([["M", 10], ["XL", 2]]);
    expect(tidy.stock).toBe(12);

    // Every size the owner left alone went meanwhile: nothing is left to sell.
    await prisma.storeProductSize.deleteMany({ where: { productId: prod.id } });
    expect(await saveDrawnProduct(store, prod.id, { name: "Tee", price: "100", active: "on", sizes: "M: 10", sizesBase: "M: 10", stockBase: "12" })).toMatchObject({ ok: true });
    expect(await prisma.storeProduct.findUniqueOrThrow({ where: { id: prod.id }, include: { sizes: true } })).toMatchObject({ stock: 0, sizes: [] });
  });

  it("a product with no sizes keeps an order's take unless the owner changed its Stock", async () => {
    const store = await makeStore("race-plain", owner);
    const prod = await prisma.storeProduct.create({ data: { storeId: store.id, slug: "tote", name: "Tote", priceCents: 10000, stock: 5 } });
    const order = await prisma.storeOrder.create({ data: { reference: `KG-${SUFFIX}P`, storeId: store.id, email: "s@example.test", name: "S", subtotalCents: 1, totalCents: 1 } });
    expect(await markOrderPaid({ id: order.id, storeId: store.id, lines: [{ productId: prod.id, size: "", qty: 2 }] }, {})).toBe(true);
    await saveDrawnProduct(store, prod.id, { name: "Tote 2", price: "100", stock: "5", sizes: "", sizesBase: "", stockBase: "5" });
    expect(await prisma.storeProduct.findUniqueOrThrow({ where: { id: prod.id } })).toMatchObject({ name: "Tote 2", stock: 3 });
    await saveDrawnProduct(store, prod.id, { name: "Tote 2", price: "100", stock: "7", sizes: "", sizesBase: "", stockBase: "3" });
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: prod.id } })).stock).toBe(7);
    // An unreadable "as loaded" field is ignored: the owner's numbers are saved as sent.
    await saveDrawnProduct(store, prod.id, { name: "Tote 2", price: "100", stock: "9", sizes: "", sizesBase: "S: lots", stockBase: "9" });
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: prod.id } })).stock).toBe(9);
    await saveDrawnProduct(store, prod.id, { name: "Tote 2", price: "100", stock: "4", sizes: "", sizesBase: "", stockBase: "x" });
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: prod.id } })).stock).toBe(4);
  });

  it("can't touch another store's product, and says so at the plan's limit", async () => {
    const store = await makeStore("edit-guard", owner, { plan: "starter" });
    const theirs = await makeStore("edit-theirs", other);
    const prod = await prisma.storeProduct.create({ data: { storeId: theirs.id, slug: "x", name: "X", priceCents: 100 } });
    expect(await saveDrawnProduct(store, prod.id, { name: "Hijack", price: "1" })).toMatchObject({ ok: false, message: "That product isn't in this store." });
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: prod.id } })).name).toBe("X");
    await prisma.storeProduct.createMany({ data: Array.from({ length: 150 }, (_, i) => ({ storeId: store.id, slug: `b-${i}`, name: `B ${i}`, priceCents: 100 })) });
    expect(await saveDrawnProduct(store, null, { name: "One more", price: "10" })).toMatchObject({ ok: false, message: expect.stringContaining("plan allows up to 150") });
  });
});

describe("product actions and who may use them", () => {
  it("Save product goes to the list with its note; Save changes with the price note only for a new price", async () => {
    const store = await makeStore("act", owner, { staff });
    signIn(staff);
    const added = await nextError(saveProductAction(store.slug, null, {}, formOf({ name: "Heavyweight tee", price: "380", stock: "24", active: "on" })));
    const id = /\?saved=([a-z0-9]+);/.exec(added)?.[1];
    expect(id).toBeTruthy();
    signIn(owner);
    // Approved 28 Dec: an edit that keeps the price gets "Changes saved. They show in your store now."
    expect(await nextError(saveProductAction(store.slug, id!, {}, formOf({ name: "Heavyweight tee", price: "380", stock: "20", active: "on" })))).toMatch(
      new RegExp(`/dashboard/${store.slug}/products\\?changed=1;`),
    );
    expect(await nextError(saveProductAction(store.slug, id!, {}, formOf({ name: "Heavyweight tee", price: "350", stock: "20", active: "on" })))).toMatch(/\?changed=price;/);
    expect(await saveProductAction(store.slug, id!, {}, formOf({ name: "", price: "350" }))).toMatchObject({ ok: false });
    // A hidden product's edit isn't drawn with a note.
    expect(await nextError(saveProductAction(store.slug, id!, {}, formOf({ name: "Heavyweight tee", price: "300", stock: "20" })))).toMatch(
      new RegExp(`/dashboard/${store.slug}/products;`),
    );
    // Hide it instead, then delete.
    await nextError(setProductActiveAction(store.slug, id!, false));
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: id! } })).active).toBe(false);
    expect(await nextError(deleteProductAction(store.slug, id!, formOf({ confirm: "on" })))).toMatch(/\/products;/);
    expect(await prisma.storeProduct.findUnique({ where: { id: id! } })).toBeNull();
  });

  it("keeps other stores and signed-out people out", async () => {
    const store = await makeStore("act-guard", owner);
    const prod = await prisma.storeProduct.create({ data: { storeId: store.id, slug: "x", name: "X", priceCents: 100 } });
    signIn(other);
    expect(await nextError(saveProductAction(store.slug, prod.id, {}, formOf({ name: "Hijack", price: "1" })))).toMatch(/404/);
    expect(await nextError(deleteProductAction(store.slug, prod.id, formOf({ confirm: "on" })))).toMatch(/404/);
    signIn(null);
    expect(await nextError(saveProductAction(store.slug, null, {}, formOf({ name: "X", price: "1" })))).toMatch(/REDIRECT/);
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: prod.id } })).name).toBe("X");
  });
});

describe("EM-owner-stock", () => {
  it("is the drawn email, sold-out rows first", () => {
    const mail = ownerStockEmail({ name: "Kgosi demo: Streetwear", slug: "streetwear" }, "Amahle Dlamini", [
      { label: "Meridian Tee, L", left: 2 },
      { label: "Meridian Tee, XL", left: 0 },
      { label: "Carry Tote, One size", left: 0 },
    ], "https://kgosi.shop");
    expect(mail.subject).toBe("2 sizes sold out in Kgosi demo: Streetwear");
    expect(mail.text).toContain("Kgosi demo: Streetwear · Stock");
    expect(mail.text).toContain("Something sold out, Amahle.");
    expect(mail.text).toContain("After today’s paid orders, these sizes sold out or are running low. Shoppers see sold-out sizes greyed out and can’t add them to their bag.");
    expect(mail.text).toContain("Meridian Tee, XL: Sold out\nCarry Tote, One size: Sold out\nMeridian Tee, L: 2 left");
    expect(mail.text).toContain("Update stock: https://kgosi.shop/dashboard/streetwear/products");
    expect(mail.text).toContain("You get this email when something sells out or runs low, at most once a day. You keep 100% of your sales.");
    expect(STOCK_EMAIL_FOOTER).toBe("You get this email when something sells out or runs low, at most once a day.");
    expect(mail.text).not.toContain("Stock page");
    expect(mail.html).toContain(">Sold out</td>");
    expect(mail.html).toContain("kgosi-seal.png");
    const one = ownerStockEmail({ name: "S", slug: "s" }, "", [{ label: "A, One size", left: 0 }], "https://kgosi.shop");
    expect(one.subject).toBe("1 size sold out in S");
    expect(one.text).toContain("Something sold out.");
    // Approved 28 Dec: only running low.
    const low = ownerStockEmail({ name: "Kgosi demo: Streetwear", slug: "streetwear" }, "Amahle", [{ label: "Meridian Tee, L", left: 3 }], "https://kgosi.shop");
    expect(low.subject).toBe("Running low in Kgosi demo: Streetwear");
    expect(low.text).toContain("Something is running low, Amahle.");
    expect(low.text).toContain("Meridian Tee, L: 3 left");
    // Approved 29 Dec: the low-only line.
    expect(low.text).toContain("After today’s paid orders, these are running low.");
    expect(low.text).not.toContain("greyed out");
    expect(low.text).toContain("Update stock: https://kgosi.shop/dashboard/streetwear/products");
    expect(low.text).toContain("You get this email when something sells out or runs low, at most once a day. You keep 100% of your sales.");
    expect(low.html).toContain("Something is running low, Amahle.");
    expect(low.html).toContain("You get this email when something sells out or runs low, at most once a day.");
    expect(low.text).not.toContain("sold out in");
    expect(ownerStockEmail({ name: "S", slug: "s" }, " ", [{ label: "A, M", left: 1 }]).text).toContain("Something is running low.");
    expect(stockLabel("Carry Tote", "")).toBe("Carry Tote, One size");
    expect(LOW_STOCK).toBe(3);
    expect(sastDay(new Date("2026-12-28T22:30:00Z"))).toBe("2026-12-29");
  });

  it("goes once a day to each owner after a paid order sells something out", async () => {
    const store = await makeStore("stock", owner);
    const tee = await prisma.storeProduct.create({
      data: { storeId: store.id, slug: "tee", name: "Meridian Tee", priceCents: 100, stock: 3, sizes: { create: [{ label: "XL", stock: 1 }, { label: "L", stock: 2 }] } },
    });
    const tote = await prisma.storeProduct.create({ data: { storeId: store.id, slug: "tote", name: "Carry Tote", priceCents: 100, stock: 9 } });
    const order = await prisma.storeOrder.create({
      data: { reference: `KG-${SUFFIX}A`, storeId: store.id, email: "s@example.test", name: "S", subtotalCents: 100, totalCents: 100 },
    });
    const lines = [
      { productId: tee.id, size: "XL", qty: 1 },
      { productId: tee.id, size: "XL", qty: 0 },
      { productId: tote.id, size: "", qty: 1 },
      { productId: null, size: "", qty: 1 },
    ];
    expect(await markOrderPaid({ id: order.id, storeId: store.id, lines }, {})).toBe(true);
    // On (approved 28 Dec): the paid order queued one email for the owner.
    expect(OWNER_STOCK_EMAIL_ON).toBe(true);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: "owner_stock" } })).toBe(1);
    // At most one a day: another order that day queues nothing more.
    expect(await queueStockEmail(store.id, lines)).toBe(0);
    expect(await queueStockEmail(store.id, lines, new Date(), false)).toBe(0);
    const sent = await prisma.emailOutbox.findMany({ where: { storeId: store.id, kind: "owner_stock" } });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: owner.email, subject: `1 size sold out in Store stock` });
    expect(sent[0].body).toContain("Meridian Tee, XL: Sold out");
    expect(sent[0].body).not.toContain("Carry Tote");
    // Only running low, on another day: the low-only email.
    expect(await stockAfterOrder(store.id, [{ productId: tee.id, size: "L" }])).toEqual([{ label: "Meridian Tee, L", left: 2 }]);
    expect(await queueStockEmail(store.id, [{ productId: tee.id, size: "L" }], new Date(Date.now() + 2 * 86_400_000))).toBe(1);
    const low = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: store.id, kind: "owner_stock", subject: "Running low in Store stock" } });
    expect(low.body).toContain("Meridian Tee, L: 2 left");
    // 8 left isn’t running low: nothing goes.
    expect(await stockAfterOrder(store.id, [{ productId: tote.id, size: "" }])).toEqual([]);
    expect(await queueStockEmail(store.id, [{ productId: tote.id, size: "" }], new Date(Date.now() + 4 * 86_400_000))).toBe(0);
    expect(await stockAfterOrder(store.id, [])).toEqual([]);
    expect(await stockAfterOrder(store.id, [{ productId: "missing", size: "" }])).toEqual([]);
    expect(await queueStockEmail(`nostore-${SUFFIX}`, [{ productId: tee.id, size: "XL" }], new Date(), true)).toBe(0);
  });

  it("never lets a mail problem undo a payment, and passes queue errors on", async () => {
    const store = await makeStore("stock-err", owner);
    const tee = await prisma.storeProduct.create({ data: { storeId: store.id, slug: "tee", name: "Tee", priceCents: 100, stock: 1 } });
    const order = await prisma.storeOrder.create({
      data: { reference: `KG-${SUFFIX}B`, storeId: store.id, email: "s@example.test", name: "S", subtotalCents: 100, totalCents: 100 },
    });
    vi.spyOn(prisma.emailOutbox, "create").mockRejectedValue(new Error("db down"));
    expect(await markOrderPaid({ id: order.id, storeId: store.id, lines: [{ productId: tee.id, size: "", qty: 1 }] }, {})).toBe(true);
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("paid");
    await expect(queueStockEmail(store.id, [{ productId: tee.id, size: "" }], new Date(), true)).rejects.toThrow("db down");
    // A repeated day only skips the duplicate.
    vi.spyOn(prisma.emailOutbox, "create").mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "t" }));
    expect(await queueStockEmail(store.id, [{ productId: tee.id, size: "" }], new Date(Date.now() + 5 * 86_400_000), true)).toBe(0);
    vi.restoreAllMocks();
  });

});
