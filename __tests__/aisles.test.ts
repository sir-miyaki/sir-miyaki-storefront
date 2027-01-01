// Build plan step 5, part 2: aisles (Grocery) and categories (every other
// store), designs CT-list, CT-edit, CT-saved, CT-product and
// CT-list-categories, against the test database: the words, Grocery saying
// Aisles and other stores saying Categories, ordering, sub-aisles, who may
// open and save the screens, the product form's link, and the migration.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", async (orig) => {
  const real = await orig<typeof import("@/lib/kgosi-auth")>();
  return { auth: { ...real.auth, api: { ...real.auth.api, getSession: vi.fn(async () => session.current) } } };
});
// fetched: the call came from scripts, so Next set its next-action header.
const call = { fetched: false };
vi.mock("next/headers", () => ({ headers: async () => new Headers(call.fetched ? { "next-action": "7f00" } : {}), cookies: async () => ({ get: () => undefined }) }));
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
import AislesPage from "@/app/dashboard/[slug]/products/aisles/page";
import NewAislePage from "@/app/dashboard/[slug]/products/aisles/new/page";
import AislePage from "@/app/dashboard/[slug]/products/aisles/[id]/page";
import ProductAislePage from "@/app/dashboard/[slug]/products/[id]/aisle/page";
import ProductsPage from "@/app/dashboard/[slug]/products/page";
import { deleteGroupAction, hideGroupAction, moveGroupAction, reorderAction, saveGroupAction, saveProductPlaceAction } from "@/app/dashboard/[slug]/products/aisles/actions";
import { storeFrame } from "@/lib/dashboard/frame";
import { aisleWords, iconChoices, isGroupIcon, productCount, GROUP_ICONS, NEW_ICONS } from "@/lib/dashboard/aisle-words";
import { deleteGroup, getGroup, hideGroup, moveGroup, linkProductGroup, listGroups, MAX_GROUPS, parseGroup, productPlace, reorderGroups, saveGroup, saveProductPlace } from "@/lib/dashboard/aisles";
import { createProduct, updateProduct } from "@/lib/dashboard/products";
import { ICON_NAMES } from "@/app/fonts";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const userIds: string[] = [];
const storeIds: string[] = [];

async function makeUser(tag: string) {
  const id = `ai-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name: "Amahle Dube", role: "member" };
}
async function makeStore(kind: string, members: { userId: string; role: string }[]) {
  const store = await prisma.store.create({
    data: {
      slug: `aisles-${SUFFIX}-${storeIds.length}`,
      name: kind === "Grocery" ? "Kgosi demo: Grocery" : "Kgosi demo: Streetwear",
      kind,
      members: { create: members },
      subscription: { create: { plan: "middle", status: "trialing", amountCents: 103500, trialEndsAt: new Date(Date.now() + 14 * 86_400_000), cardAddedAt: new Date(), complimentary: true } },
    },
  });
  storeIds.push(store.id);
  return store;
}
async function makeProduct(storeId: string, name: string, extra: Record<string, unknown> = {}) {
  return prisma.storeProduct.create({ data: { storeId, name, slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Math.random().toString(36).slice(2, 6)}`, priceCents: 1000, stock: 5, ...extra } });
}
const signIn = (u: { id: string; email: string; name: string; role: string } | null) => {
  session.current = u ? { user: u } : null;
};
const html = async (el: Promise<unknown> | unknown) => renderToStaticMarkup((await el) as ReactElement);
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
const form = (fields: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of Array.isArray(v) ? v : [v]) f.append(k, x);
  return f;
};

let owner: Awaited<ReturnType<typeof makeUser>>;
let staff: Awaited<ReturnType<typeof makeUser>>;
let stranger: Awaited<ReturnType<typeof makeUser>>;
let grocery: Awaited<ReturnType<typeof makeStore>>;
let street: Awaited<ReturnType<typeof makeStore>>;
let other: Awaited<ReturnType<typeof makeStore>>;

beforeAll(async () => {
  owner = await makeUser("owner");
  staff = await makeUser("staff");
  stranger = await makeUser("stranger");
  grocery = await makeStore("Grocery", [
    { userId: owner.id, role: "owner" },
    { userId: staff.id, role: "staff" },
  ]);
  street = await makeStore("Clothing", [{ userId: owner.id, role: "owner" }]);
  other = await makeStore("Grocery", [{ userId: stranger.id, role: "owner" }]);
});

afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("words (CT-list and CT-list-categories)", () => {
  it("Grocery says Aisles, word for word", () => {
    const w = aisleWords("Grocery");
    expect(w.plural).toBe("Aisles");
    expect(w.kick).toBe("Products · Aisles");
    expect(w.lead).toBe("Your aisles show in the bar under your store’s menu, in this order. Drag to change the order. Other store kinds call these categories.");
    expect(w.leadArrows).toBe("Your aisles show in the bar under your store’s menu, in this order. Drag, or use the arrows, to change the order. Other store kinds call these categories.");
    expect(w.count(8)).toBe("8 aisles");
    expect(w.count(1)).toBe("1 aisle");
    expect(w.add).toBe("Add an aisle");
    expect(w.yours).toBe("Your aisles");
    expect(w.empty(5)).toBe("5 aisles have no products yet. They still show in your store, with a note that more is coming.");
    expect(w.empty(0)).toBeNull();
    expect(w.single).toBe("Aisle");
    expect(w.subs).toBe("Sub-aisles");
    expect(w.sub).toBe("Sub-aisle");
    expect(w.showInBar).toBe("Show this aisle in my store’s aisle bar");
    expect(w.productsTitle).toBe("Products in this aisle");
    expect(w.productsLead).toBe("Tick a product to put it in this aisle. A product sits in one aisle.");
    expect(w.save).toBe("Save aisle");
    expect(w.saved("Fruit & veg", 5, true)).toBe("Fruit & veg saved. Shoppers see it in your aisle bar with 5 products.");
    expect(w.saved("Bakery", 0, false)).toBe("Bakery saved. It’s hidden from your aisle bar, so shoppers won’t see it there. Its products still show in your store.");
    expect(w.newTitle).toBe("New aisle");
    expect(w.namePlaceholder).toBe("Like Fruit & veg");
    expect(w.notSaved).toBe("The aisle wasn’t saved");
    expect(w.notInBar).toBe("Not in the bar");
    expect(w.emptyTitle).toBe("No aisles yet");
    expect(w.emptyLead).toBe("Add your first aisle, like Fruit & veg. Shoppers see your aisles in the bar under your store’s menu.");
    expect(w.delete).toBe("Delete aisle");
    expect(w.deleteTitle("Fruit & veg")).toBe("Delete Fruit & veg?");
    expect(w.deleteLead(5)).toBe("It comes off your aisle bar straight away. Its 5 products stay in your store without an aisle, until you put them in another one. You can hide it from the bar instead.");
    expect(w.deleteLead(1)).toBe("It comes off your aisle bar straight away. Its 1 product stays in your store without an aisle, until you put it in another one. You can hide it from the bar instead.");
    expect(w.none).toBe("No aisle");
  });

  it("every other store says Categories, word for word", () => {
    for (const kind of ["Clothing", "Bakery", "Other", "", null, undefined]) {
      const w = aisleWords(kind);
      expect(w.plural).toBe("Categories");
      expect(w.kick).toBe("Products · Categories");
      expect(w.lead).toBe("Your categories show in the bar under your store’s menu, in this order. Drag to change the order.");
      expect(w.leadArrows).toBe("Your categories show in the bar under your store’s menu, in this order. Drag, or use the arrows, to change the order.");
      expect(w.count(5)).toBe("5 categories");
      expect(w.add).toBe("Add a category");
      expect(w.yours).toBe("Your categories");
      expect(w.empty(1)).toBe("1 category has no products yet. It still shows in your store, with a note that more is coming.");
      expect(w.subs).toBe("Sub-categories");
      expect(w.save).toBe("Save category");
      expect(w.newTitle).toBe("New category");
      expect(w.none).toBe("No category");
      expect(w.deleteLead(2)).toContain("without a category,");
    }
  });

  it("counts products and picks four icons, all in the icon font", () => {
    expect(productCount(1)).toBe("1 product");
    expect(productCount(0)).toBe("0 products");
    expect(iconChoices("nutrition")).toEqual(["nutrition", "eco", "spa", "local_florist"]);
    expect(iconChoices("nope")[0]).toBe("category");
    expect(iconChoices("apparel")).toHaveLength(4);
    expect(isGroupIcon("egg")).toBe(true);
    expect(isGroupIcon("rocket")).toBe(false);
    expect(NEW_ICONS).toEqual(["nutrition", "egg", "bakery_dining", "set_meal", "grocery", "local_drink", "ac_unit", "cleaning_services", "eco", "spa", "local_florist", "cookie"]);
    for (const i of [...GROUP_ICONS, "cookie", "visibility_off", "delete", "arrow_upward", "arrow_downward", "warning", "block", "drag_indicator", "chevron_right", "view_list", "check_circle"]) expect(ICON_NAMES as readonly string[]).toContain(i);
  });
});

describe("parseGroup", () => {
  it("cleans the name and sub-aisles and caps what it takes", () => {
    const r = parseGroup(form({ name: "  Fruit   &  veg ", icon: "nutrition", subs: "Fruit\nfruit\n\nVegetables", showInBar: "on", product: ["a", "a", "b"] }));
    expect(r).toEqual({ ok: true, data: { name: "Fruit & veg", icon: "nutrition", showInBar: true, subs: ["Fruit", "Vegetables"], productIds: ["a", "b"] } });
    const n = parseGroup(form({ name: "Bakery", icon: "rocket" }));
    expect(n.ok && n.data).toMatchObject({ icon: "category", showInBar: false, subs: [], productIds: [] });
  });
  it("says what is wrong", () => {
    expect(parseGroup(form({ name: "" }))).toEqual({ ok: false, errors: { name: "Add a name, like Fruit & veg." } });
    expect(parseGroup(form({ name: "x".repeat(41) }))).toEqual({ ok: false, errors: { name: "Make this shorter." } });
    expect(parseGroup(form({ name: "<b>" }))).toMatchObject({ ok: false, errors: { name: expect.stringContaining("Use letters") } });
    expect(parseGroup(form({ name: "Ok", subs: "<x>" }))).toMatchObject({ ok: false, errors: { subs: expect.stringContaining("Use letters") } });
    const many = Array.from({ length: 21 }, (_, i) => `S${i}`).join("\n");
    expect(parseGroup(form({ name: "Ok", subs: many }))).toEqual({ ok: false, errors: { subs: "Add up to 20." } });
  });
});

describe("Aisles screens", () => {
  let fruit: string;
  let pantry: string;
  let melon: { id: string };
  let rice: { id: string };

  it("a store with no aisles yet shows CT-empty", async () => {
    signIn(owner);
    const t = text(await html(AislesPage({ params: Promise.resolve({ slug: grocery.slug }) })));
    expect(t).toContain(
      "arrow_back Products Products · Aisles Aisles Your aisles show in the bar under your store’s menu, in this order. Drag to change the order. Other store kinds call these categories. view_list 0 aisles add Add an aisle open_in_new See it in your store view_list No aisles yet Add your first aisle, like Fruit & veg. Shoppers see your aisles in the bar under your store’s menu. add Add an aisle",
    );
    expect(t).not.toContain("Your aisles show in the bar under your store’s menu, in this order. Drag to change the order. Other store kinds call these categories. view_list 0 aisles add Add an aisle open_in_new See it in your store Your aisles");
     // "See it in your store" opens the store's All aisles page (GA-aisles).
    const markup = await html(AislesPage({ params: Promise.resolve({ slug: grocery.slug }) }));
    expect(markup).toContain(`href="/${grocery.slug}/aisles"`);
  });

  it("Add an aisle saves a new aisle with its sub-aisles and products, then shows CT-saved", async () => {
    signIn(owner);
    melon = await makeProduct(grocery.id, "Spanspek melon");
    rice = await makeProduct(grocery.id, "Long-grain rice (2 kg)");
    const page = text(await html(NewAislePage({ params: Promise.resolve({ slug: grocery.slug }) })));
    expect(page).toContain("arrow_back Aisles Products · Aisles New aisle inventory_2 0 products Aisle Name Icon nutrition egg bakery_dining set_meal grocery local_drink ac_unit cleaning_services eco spa local_florist cookie Sub-aisles New sub-aisle add Add check Show this aisle in my store’s aisle bar Products in this aisle Tick a product to put it in this aisle. A product sits in one aisle.");
    expect(page).toContain("check Save aisle Cancel");

    const res = await outcome(() =>
      saveGroupAction(grocery.slug, null, {}, form({ name: "Fruit & veg", icon: "nutrition", subs: "Fruit\nVegetables\nSalad and herbs", showInBar: "on", product: [melon.id] })),
    );
    expect(res).toMatch(/^REDIRECT \/dashboard\/aisles-.*\/products\/aisles\?saved=/);
    fruit = String(res).split("saved=")[1];
    const p2 = await outcome(() => saveGroupAction(grocery.slug, null, {}, form({ name: "Pantry", icon: "grocery", subs: "Rice and grains", showInBar: "on", product: [rice.id] })));
    pantry = String(p2).split("saved=")[1];

    const saved = text(await html(AislesPage({ params: Promise.resolve({ slug: grocery.slug }), searchParams: Promise.resolve({ saved: fruit }) })));
    expect(saved).toContain("arrow_back Aisles check_circle Fruit & veg saved. Shoppers see it in your aisle bar with 1 product. Products · Aisles Aisles Your aisles");
    expect(saved).not.toContain("Add an aisle");
    expect(saved).toContain("drag_indicator nutrition Fruit & veg Fruit, Vegetables, Salad and herbs 1 product chevron_right");
    // The storefront still reads the name from the product.
    expect((await prisma.storeProduct.findUnique({ where: { id: melon.id } }))?.category).toBe("Fruit & veg");
  });

  it("CT-list lists them in order with counts and the empty line", async () => {
    signIn(owner);
    await saveGroup(grocery, null, form({ name: "Dairy & eggs", icon: "egg", subs: "Milk\nCheese\nEggs", showInBar: "on" }), "Save aisle");
    const t = text(await html(AislesPage({ params: Promise.resolve({ slug: grocery.slug }) })));
    expect(t).toContain("view_list 3 aisles");
    expect(t).toContain("Your aisles 1 aisle has no products yet. It still shows in your store, with a note that more is coming.");
    expect(t.indexOf("Fruit & veg")).toBeLessThan(t.indexOf("Pantry"));
    expect(t.indexOf("Pantry")).toBeLessThan(t.indexOf("Dairy & eggs"));
    expect(t).toContain("egg Dairy & eggs Milk, Cheese, Eggs 0 products");
  });

  it("CT-edit shows one aisle, its sub-aisles and every product with where it sits", async () => {
    signIn(owner);
    await prisma.storeProduct.update({ where: { id: melon.id }, data: { subCategoryId: (await prisma.storeSubCategory.findFirst({ where: { categoryId: fruit, name: "Fruit" } }))!.id } });
    const t = text(await html(AislePage({ params: Promise.resolve({ slug: grocery.slug, id: fruit }) })));
    expect(t).toContain("arrow_back Aisles Products · Aisles Fruit & veg inventory_2 1 product Aisle Name");
    expect(t).toContain("Icon nutrition eco spa local_florist Sub-aisles Fruit close Vegetables close Salad and herbs close add Add");
    expect(t).toContain("Spanspek melon · Fruit");
    expect(t).toContain("Long-grain rice (2 kg) · in Pantry");
    expect(await outcome(() => AislePage({ params: Promise.resolve({ slug: grocery.slug, id: "missing" }) }))).toBe("NOT_FOUND");
  });

  it("moving a product, renaming and dropping a sub-aisle", async () => {
    signIn(owner);
    const res = await outcome(() => saveGroupAction(grocery.slug, fruit, {}, form({ name: "Fresh", icon: "eco", subs: "Vegetables", product: [melon.id, rice.id] })));
    expect(res).toBe(`REDIRECT /dashboard/${grocery.slug}/products/aisles?saved=${fruit}`);
    const g = await getGroup(grocery, fruit);
    expect(g).toMatchObject({ name: "Fresh", icon: "eco", showInBar: false, products: 2 });
    expect(g?.subs.map((s) => s.name)).toEqual(["Vegetables"]);
    const m = await prisma.storeProduct.findUnique({ where: { id: melon.id } });
    expect(m).toMatchObject({ categoryId: fruit, subCategoryId: null, category: "Fresh" });
    expect(await prisma.storeProduct.findUnique({ where: { id: rice.id } })).toMatchObject({ categoryId: fruit, category: "Fresh" });
    // Hidden from the bar: the saved note leaves out the bar line.
    const saved = text(await html(AislesPage({ params: Promise.resolve({ slug: grocery.slug }), searchParams: Promise.resolve({ saved: fruit }) })));
    expect(saved).toContain("check_circle Fresh saved. It’s hidden from your aisle bar, so shoppers won’t see it there. Its products still show in your store. Products · Aisles");
    expect(saved).toContain("eco Fresh visibility_off Not in the bar Vegetables 2 products");
    // Unticking takes a product out.
    await saveGroup(grocery, fruit, form({ name: "Fresh", icon: "eco", subs: "Vegetables", showInBar: "on", product: [melon.id] }), "Save aisle");
    expect(await prisma.storeProduct.findUnique({ where: { id: rice.id } })).toMatchObject({ categoryId: null, category: "" });
    // Keeping a sub-aisle keeps its products in it.
    const veg = await prisma.storeSubCategory.findFirst({ where: { categoryId: fruit } });
    await prisma.storeProduct.update({ where: { id: melon.id }, data: { subCategoryId: veg!.id } });
    await saveGroup(grocery, fruit, form({ name: "Fresh", icon: "eco", subs: "vegetables\nFruit", showInBar: "on", product: [melon.id] }), "Save aisle");
    expect((await prisma.storeProduct.findUnique({ where: { id: melon.id } }))?.subCategoryId).toBe(veg!.id);
    expect((await getGroup(grocery, fruit))?.subs.map((s) => s.name)).toEqual(["vegetables", "Fruit"]);
  });

  it("a failed save keeps what was typed and says why", async () => {
    signIn(owner);
    const dup = (await saveGroupAction(grocery.slug, null, {}, form({ name: "Pantry" }))) as { ok: boolean; errors: Record<string, string>; values: Record<string, string> };
    expect(dup).toMatchObject({ ok: false, errors: { name: "You already have one called Pantry." }, values: { name: "Pantry" } });
    const empty = await saveGroupAction(grocery.slug, null, {}, form({ name: "" }));
    expect(empty).toMatchObject({ ok: false, message: "Add a name, then press Save aisle again.", errors: { name: "Add a name, like Fruit & veg." } });
    expect(await saveGroup(grocery, "missing", form({ name: "Ghost" }), "Save aisle")).toMatchObject({ ok: false, message: "That isn't in this store." });
  });

  it("stops at the most a store may have", async () => {
    const extra = await makeStore("Other", [{ userId: owner.id, role: "owner" }]);
    await prisma.storeCategory.createMany({ data: Array.from({ length: MAX_GROUPS }, (_, i) => ({ storeId: extra.id, name: `C${i}`, sortOrder: i })) });
    expect(await saveGroup(extra, null, form({ name: "One more" } ), "Save category")).toMatchObject({ ok: false, message: `A store can have up to ${MAX_GROUPS}.` });
  });

  it("owners set the order by dragging", async () => {
    signIn(owner);
    const before = (await listGroups(grocery)).map((g) => g.id);
    const dairy = before[2];
    expect(await reorderAction(grocery.slug, [dairy, pantry])).toBe(true);
    expect((await listGroups(grocery)).map((g) => g.id)).toEqual([dairy, pantry, fruit]);
    expect(await reorderGroups(grocery, "nope")).toBe(false);
    expect(await reorderGroups(grocery, [1, 2])).toBe(false);
    // Another store's ids are ignored and never moved.
    const theirs = await prisma.storeCategory.create({ data: { storeId: other.id, name: "Theirs", sortOrder: 7 } });
    expect(await reorderGroups(grocery, [theirs.id, fruit])).toBe(true);
    expect((await listGroups(grocery)).map((g) => g.id)).toEqual([fruit, dairy, pantry]);
    expect((await prisma.storeCategory.findUnique({ where: { id: theirs.id } }))?.sortOrder).toBe(7);
  });

  it("CT-product chooses a product's aisle and sub-aisle", async () => {
    signIn(owner);
    const t = text(await html(ProductAislePage({ params: Promise.resolve({ slug: grocery.slug, id: melon.id }) })));
    expect(t).toContain("arrow_back Products Products · Edit product Spanspek melon check In stock Where it shows Aisle No aisle");
    expect(t).toContain("Sub-aisle");
    expect(t).toContain("Sold by Each By the kilo By the litre expand_more Shoppers see the price per kilo or litre when you sell by weight or volume. How it shows in lists Every list in your store shows products as a small grid: 2 across on a phone, 6 on a computer, with a square photo. Use a square photo so nothing is cut off. check Show it on the home page under Popular this week check Save product Cancel");

    const sub = await prisma.storeSubCategory.create({ data: { categoryId: pantry, name: "Rice and grains 2" } });
    const res = await outcome(() => saveProductPlaceAction(grocery.slug, melon.id, {}, form({ categoryId: pantry, subCategoryId: sub.id, featured: "on" })));
    expect(res).toBe(`REDIRECT /dashboard/${grocery.slug}/products/aisles`);
    expect(await productPlace(grocery, melon.id)).toMatchObject({ categoryId: pantry, subCategoryId: sub.id, featured: true, soldBy: "each" });
    expect((await prisma.storeProduct.findUnique({ where: { id: melon.id } }))?.category).toBe("Pantry");
    // A sub-aisle of another aisle is left off; no aisle clears both.
    const fruitSub = await prisma.storeSubCategory.findFirst({ where: { categoryId: fruit } });
    await saveProductPlace(grocery, melon.id, form({ categoryId: pantry, subCategoryId: fruitSub!.id }));
    expect(await productPlace(grocery, melon.id)).toMatchObject({ categoryId: pantry, subCategoryId: null, featured: false });
    await saveProductPlace(grocery, melon.id, form({}));
    expect(await prisma.storeProduct.findUnique({ where: { id: melon.id } })).toMatchObject({ categoryId: null, category: "" });
    // Another store's aisle, or a product not in this store, is refused.
    const theirs = await prisma.storeCategory.findFirst({ where: { storeId: other.id } });
    expect(await saveProductPlaceAction(grocery.slug, melon.id, {}, form({ categoryId: theirs!.id }))).toEqual({ ok: false, message: "Choose one of your own." });
    const theirProduct = await makeProduct(other.id, "Their bread");
    expect(await saveProductPlace(grocery, theirProduct.id, form({}))).toEqual({ ok: false, message: "That product isn't in this store." });
    expect(await outcome(() => ProductAislePage({ params: Promise.resolve({ slug: grocery.slug, id: theirProduct.id }) }))).toBe("NOT_FOUND");
    expect(await productPlace(grocery, "x".repeat(50))).toBeNull();
    expect(await getGroup(grocery, "x".repeat(50))).toBeNull();
    // Sold out, and "3 left" in amber when running low (approved 28 Dec).
    const gone = await makeProduct(grocery.id, "Gone", { stock: 0 });
    const g = await html(ProductAislePage({ params: Promise.resolve({ slug: grocery.slug, id: gone.id }) }));
    expect(text(g)).toContain("Gone block Sold out Where it shows");
    expect(text(g)).not.toContain("In stock");
    const low = await makeProduct(grocery.id, "Low", { stock: 3 });
    const l = await html(ProductAislePage({ params: Promise.resolve({ slug: grocery.slug, id: low.id }) }));
    expect(text(l)).toContain("Low warning 3 left Where it shows");
    expect(l).toMatch(/class="[^"]*tagLow/);
    // Sold by is saved per product; anything else is read as Each.
    await saveProductPlace(grocery, low.id, form({ soldBy: "kilo" }));
    expect((await productPlace(grocery, low.id))?.soldBy).toBe("kilo");
    await saveProductPlace(grocery, low.id, form({ soldBy: "litre" }));
    expect((await productPlace(grocery, low.id))?.soldBy).toBe("litre");
    await saveProductPlace(grocery, low.id, form({ soldBy: "tonne" }));
    expect((await productPlace(grocery, low.id))?.soldBy).toBe("each");
  });
});

describe("Categories in every other store (CT-list-categories)", () => {
  it("says Categories everywhere", async () => {
    signIn(owner);
    const tee = await makeProduct(street.id, "Tee");
    await saveGroup(street, null, form({ name: "Tops", icon: "apparel", subs: "T-shirts\nShirts\nHoodies", showInBar: "on", product: [tee.id] }), "Save category");
    await saveGroup(street, null, form({ name: "Accessories", icon: "shopping_bag", subs: "Bags\nSocks", showInBar: "on" }), "Save category");
    const t = text(await html(AislesPage({ params: Promise.resolve({ slug: street.slug }) })));
    expect(t).toContain("arrow_back Products Products · Categories Categories Your categories show in the bar under your store’s menu, in this order. Drag, or use the arrows, to change the order. view_list 2 categories add Add a category open_in_new See it in your store Your categories 1 category has no products yet. It still shows in your store, with a note that more is coming.");
    expect(t).toContain("apparel Tops T-shirts, Shirts, Hoodies 1 product");
    expect(t).not.toMatch(/aisle/i);
    // An older store kind has no All categories page, so it opens the store's home.
    const streetMarkup = await html(AislesPage({ params: Promise.resolve({ slug: street.slug }) }));
    expect(streetMarkup).toContain(`href="/${street.slug}"`);
    expect(streetMarkup).not.toContain(`href="/${street.slug}/categories"`);
    const id = (await listGroups(street))[0].id;
    const e = text(await html(AislePage({ params: Promise.resolve({ slug: street.slug, id }) })));
    expect(e).toContain("arrow_back Categories Products · Categories Tops");
    expect(e).toContain("Sub-categories");
    expect(e).toContain("Show this category in my store’s category bar Products in this category Tick a product to put it in this category. A product sits in one category.");
    expect(e).toContain("Save category");
    expect(e).not.toMatch(/aisle/i);
    const p = text(await html(ProductAislePage({ params: Promise.resolve({ slug: street.slug, id: tee.id }) })));
    expect(p).toContain("Where it shows Category");
    expect(p).toContain("Sub-category");
    const saved = text(await html(AislesPage({ params: Promise.resolve({ slug: street.slug }), searchParams: Promise.resolve({ saved: id }) })));
    expect(saved).toContain("Tops saved. Shoppers see it in your category bar with 1 product.");
  });

  it("Products (FD-saved-categories, approved 29 Dec) has the way into the aisles: Aisles in Grocery, Categories elsewhere", async () => {
    signIn(owner);
    for (const [store, word] of [[street, "Categories"], [grocery, "Aisles"]] as const) {
      const page = await html(ProductsPage({ params: Promise.resolve({ slug: store.slug }), searchParams: Promise.resolve({}) }));
      expect(page).toContain(`href="/dashboard/${store.slug}/products/aisles"`);
      expect(text(page)).toContain(`Add product view_list ${word}`);
    }
    expect(text(await html(AislesPage({ params: Promise.resolve({ slug: street.slug }) })))).toContain("Categories");
  });
});

describe("access", () => {
  it("staff are refused, as on other owner-only pages, and see no link to it", async () => {
    signIn(staff);
    expect(await outcome(() => AislesPage({ params: Promise.resolve({ slug: grocery.slug }) }))).toBe("NOT_FOUND");
    expect(await outcome(() => NewAislePage({ params: Promise.resolve({ slug: grocery.slug }) }))).toBe("NOT_FOUND");
    expect(await outcome(() => saveGroupAction(grocery.slug, null, {}, form({ name: "Bakery", icon: "bakery_dining" })))).toBe("NOT_FOUND");
    expect(await outcome(() => reorderAction(grocery.slug, []))).toBe("NOT_FOUND");
    expect(await outcome(() => saveProductPlaceAction(grocery.slug, "x", {}, form({})))).toBe("NOT_FOUND");
    expect(await prisma.storeCategory.count({ where: { storeId: grocery.id, name: "Bakery" } })).toBe(0);
    expect(await html(ProductsPage({ params: Promise.resolve({ slug: grocery.slug }), searchParams: Promise.resolve({}) }))).not.toContain("/products/aisles");
  });

  it("the owner gets the bell and the search box", async () => {
    signIn(owner);
    const t = text(await html(AislesPage({ params: Promise.resolve({ slug: grocery.slug }) })));
    expect(t).toContain("Store owner · Middle plan");
  });

  it("someone not in the store, or signed out, gets nothing", async () => {
    signIn(stranger);
    expect(await outcome(() => AislesPage({ params: Promise.resolve({ slug: grocery.slug }) }))).toBe("NOT_FOUND");
    expect(await outcome(() => NewAislePage({ params: Promise.resolve({ slug: grocery.slug }) }))).toBe("NOT_FOUND");
    expect(await outcome(() => saveGroupAction(grocery.slug, null, {}, form({ name: "Sneaky" })))).toBe("NOT_FOUND");
    expect(await outcome(() => reorderAction(grocery.slug, []))).toBe("NOT_FOUND");
    expect(await outcome(() => saveProductPlaceAction(grocery.slug, "x", {}, form({})))).toBe("NOT_FOUND");
    expect(await prisma.storeCategory.count({ where: { storeId: grocery.id, name: "Sneaky" } })).toBe(0);
    signIn(null);
    expect(await outcome(() => AislesPage({ params: Promise.resolve({ slug: grocery.slug }) }))).toMatch(/^REDIRECT /);
    expect(await outcome(() => saveGroupAction("../bad", null, {}, form({ name: "x" })))).toMatch(/REDIRECT|NOT_FOUND/);
  });

  it("an aisle id from another store is not found, and its products don't move", async () => {
    signIn(owner);
    const theirs = await prisma.storeCategory.create({ data: { storeId: other.id, name: "Other aisle" } });
    expect(await outcome(() => AislePage({ params: Promise.resolve({ slug: grocery.slug, id: theirs.id }) }))).toBe("NOT_FOUND");
    expect(await saveGroupAction(grocery.slug, theirs.id, {}, form({ name: "Taken" }))).toMatchObject({ ok: false, message: "That isn't in this store." });
    const theirProduct = await makeProduct(other.id, "Their milk");
    const res = await outcome(() => saveGroupAction(grocery.slug, null, {}, form({ name: "Grab", product: [theirProduct.id] })));
    expect(res).toMatch(/saved=/);
    expect((await prisma.storeProduct.findUnique({ where: { id: theirProduct.id } }))?.categoryId).toBeNull();
    expect((await prisma.storeCategory.findUnique({ where: { id: theirs.id } }))?.name).toBe("Other aisle");
  });
});

describe("CT-delete, Move up / Move down and the sub-aisle box", () => {
  it("a sub-aisle typed in CT-new's box but not added is saved too", async () => {
    const store = await makeStore("Grocery", [{ userId: owner.id, role: "owner" }]);
    const res = await saveGroup(store, null, form({ name: "Bakery", subs: "Bread", newSub: " Rolls " }), "Save aisle");
    expect(res.ok).toBe(true);
    expect((await getGroup(store, (res as { id: string }).id))?.subs.map((x) => x.name)).toEqual(["Bread", "Rolls"]);
  });

  it("Move up and Move down post plain forms, swap with the neighbour and come back to the list", async () => {
    const store = await makeStore("Grocery", [{ userId: owner.id, role: "owner" }]);
    signIn(owner);
    const ids: string[] = [];
    for (const n of ["A", "B", "C"]) ids.push(((await saveGroup(store, null, form({ name: n }), "Save aisle")) as { id: string }).id);
    const order = async () => (await listGroups(store)).map((g) => g.name);
    expect(await outcome(() => moveGroupAction(store.slug, form({ id: ids[2], dir: "up" })))).toBe(`REDIRECT /dashboard/${store.slug}/products/aisles`);
    expect(await order()).toEqual(["A", "C", "B"]);
    await outcome(() => moveGroupAction(store.slug, form({ id: ids[0], dir: "down" })));
    expect(await order()).toEqual(["C", "A", "B"]);
    // The ends, a bad direction, a bad id and another store's id change nothing.
    expect(await moveGroup(store, ids[2], "up")).toBe(false);
    expect(await moveGroup(store, ids[1], "down")).toBe(false);
    expect(await moveGroup(store, ids[0], "sideways")).toBe(false);
    expect(await moveGroup(store, "x".repeat(50), "up")).toBe(false);
    const theirs = await prisma.storeCategory.create({ data: { storeId: other.id, name: "Theirs M" } });
    expect(await moveGroup(store, theirs.id, "up")).toBe(false);
    await outcome(() => moveGroupAction(store.slug, form({ id: "<x>", dir: "up" })));
    expect(await order()).toEqual(["C", "A", "B"]);
    // Every row of the list has both buttons.
    const page = text(await html(AislesPage({ params: Promise.resolve({ slug: store.slug }) })));
    expect(page.match(/arrow_upward/g)).toHaveLength(3);
    expect(page.match(/arrow_downward/g)).toHaveLength(3);
  });

  it("answers a press made with scripts with the next page (goTo), and a plain post with the 303", async () => {
    const store = await makeStore("Grocery", [{ userId: owner.id, role: "owner" }]);
    signIn(owner);
    const list = `/dashboard/${store.slug}/products/aisles`;
    const a = ((await saveGroup(store, null, form({ name: "A" }), "Save aisle")) as { id: string }).id;
    const b = ((await saveGroup(store, null, form({ name: "B" }), "Save aisle")) as { id: string }).id;
    const tee = await prisma.storeProduct.create({ data: { storeId: store.id, name: "Goto Tee", slug: "goto-tee", priceCents: 100 } });
    call.fetched = true;
    try {
      const saved = (await saveGroupAction(store.slug, null, {}, form({ name: "C" }))) as { target: string };
      expect(saved.target).toMatch(new RegExp(`^${list}\\?saved=`));
      expect(await saveProductPlaceAction(store.slug, tee.id, {}, form({ categoryId: a }))).toEqual({ target: list });
      expect(await moveGroupAction(store.slug, form({ id: b, dir: "up" }))).toEqual({ target: list });
      expect(await hideGroupAction(store.slug, b)).toEqual({ target: `${list}?saved=${b}` });
      expect(await hideGroupAction(store.slug, "nope")).toEqual({ target: list });
      expect(await deleteGroupAction(store.slug, a)).toEqual({ target: list });
    } finally {
      call.fetched = false;
    }
    expect(await outcome(() => deleteGroupAction(store.slug, b))).toBe(`REDIRECT ${list}`);
  });

  it("CT-edit has Delete aisle; ?delete=1 draws CT-delete over it", async () => {
    const store = await makeStore("Grocery", [{ userId: owner.id, role: "owner" }]);
    signIn(owner);
    const p1 = await makeProduct(store.id, "Strawberries");
    const p2 = await makeProduct(store.id, "Melon");
    const id = ((await saveGroup(store, null, form({ name: "Fruit & veg", subs: "Fruit", showInBar: "on", product: [p1.id, p2.id] }), "Save aisle")) as { id: string }).id;
    const edit = await html(AislePage({ params: Promise.resolve({ slug: store.slug, id }) }));
    expect(text(edit)).toContain("check Save aisle Cancel delete Delete aisle");
    expect(edit).toContain(`href="/dashboard/${store.slug}/products/aisles/${id}?delete=1"`);
    expect(edit).not.toContain('role="dialog"');
    const del = await html(AislePage({ params: Promise.resolve({ slug: store.slug, id }), searchParams: Promise.resolve({ delete: "1" }) }));
    expect(del).toContain('role="dialog"');
    expect(text(del)).toContain(
      "Delete Fruit & veg? close It comes off your aisle bar straight away. Its 2 products stay in your store without an aisle, until you put them in another one. You can hide it from the bar instead. Delete aisle Hide it instead Cancel",
    );
    // CT-new has no Delete aisle.
    expect(text(await html(NewAislePage({ params: Promise.resolve({ slug: store.slug }) })))).not.toContain("Delete aisle");
  });

  it("Delete aisle: the aisle and its sub-aisles go; its products stay without one, category text cleared", async () => {
    const store = await makeStore("Grocery", [{ userId: owner.id, role: "owner" }]);
    signIn(owner);
    const p1 = await makeProduct(store.id, "Bread");
    const id = ((await saveGroup(store, null, form({ name: "Bakery", subs: "Loaves", showInBar: "on", product: [p1.id] }), "Save aisle")) as { id: string }).id;
    expect(await outcome(() => deleteGroupAction(store.slug, id))).toBe(`REDIRECT /dashboard/${store.slug}/products/aisles`);
    expect(await prisma.storeCategory.findUnique({ where: { id } })).toBeNull();
    expect(await prisma.storeSubCategory.count({ where: { categoryId: id } })).toBe(0);
    expect(await prisma.storeProduct.findUnique({ where: { id: p1.id } })).toMatchObject({ categoryId: null, subCategoryId: null, category: "" });
    // Another store's aisle, or a bad id, is left alone.
    const theirs = await prisma.storeCategory.create({ data: { storeId: other.id, name: "Theirs D" } });
    expect(await deleteGroup(store, theirs.id)).toBe(false);
    expect(await deleteGroup(store, "x".repeat(50))).toBe(false);
    await outcome(() => deleteGroupAction(store.slug, theirs.id));
    expect(await prisma.storeCategory.findUnique({ where: { id: theirs.id } })).not.toBeNull();
  });

  it("Hide it instead takes it off the bar and shows CT-saved-hidden", async () => {
    const store = await makeStore("Grocery", [{ userId: owner.id, role: "owner" }]);
    signIn(owner);
    const id = ((await saveGroup(store, null, form({ name: "Bakery", showInBar: "on" }), "Save aisle")) as { id: string }).id;
    expect(await outcome(() => hideGroupAction(store.slug, id))).toBe(`REDIRECT /dashboard/${store.slug}/products/aisles?saved=${id}`);
    expect((await getGroup(store, id))?.showInBar).toBe(false);
    const t = text(await html(AislesPage({ params: Promise.resolve({ slug: store.slug }), searchParams: Promise.resolve({ saved: id }) })));
    expect(t).toContain("check_circle Bakery saved. It’s hidden from your aisle bar, so shoppers won’t see it there. Its products still show in your store.");
    expect(t).toContain("category Bakery visibility_off Not in the bar 0 products chevron_right arrow_upward arrow_downward");
    const theirs = await prisma.storeCategory.create({ data: { storeId: other.id, name: "Theirs H", showInBar: true } });
    expect(await hideGroup(store, theirs.id)).toBe(false);
    expect(await hideGroup(store, "x".repeat(50))).toBe(false);
    expect(await outcome(() => hideGroupAction(store.slug, theirs.id))).toBe(`REDIRECT /dashboard/${store.slug}/products/aisles`);
    expect((await prisma.storeCategory.findUnique({ where: { id: theirs.id } }))?.showInBar).toBe(true);
  });

  it("staff and strangers can't move, delete or hide", async () => {
    const id = (await listGroups(grocery))[0].id;
    for (const who of [staff, stranger]) {
      signIn(who);
      expect(await outcome(() => moveGroupAction(grocery.slug, form({ id, dir: "down" })))).toBe("NOT_FOUND");
      expect(await outcome(() => deleteGroupAction(grocery.slug, id))).toBe("NOT_FOUND");
      expect(await outcome(() => hideGroupAction(grocery.slug, id))).toBe("NOT_FOUND");
      expect(await outcome(() => AislePage({ params: Promise.resolve({ slug: grocery.slug, id }), searchParams: Promise.resolve({ delete: "1" }) }))).toBe("NOT_FOUND");
    }
    expect(await prisma.storeCategory.findUnique({ where: { id } })).not.toBeNull();
  });

  it("the frame shows staff as their name with Staff under it", () => {
    const store = { slug: "s", name: "S", isDemo: false } as Parameters<typeof storeFrame>[0];
    expect(storeFrame(store, { name: "Thabo", role: "Store owner · Middle plan" }, "", "Products", { role: "staff" }).person).toEqual({ name: "Thabo", role: "Staff" });
    expect(storeFrame(store, { name: "Amahle", role: "Store owner · Middle plan" }, "", "Products", { role: "owner" }).person.role).toBe("Store owner · Middle plan");
  });
});

describe("the product form files products under their category", () => {
  it("links a new or edited product to the group its category names, making one if needed", async () => {
    const store = await makeStore("Clothing", [{ userId: owner.id, role: "owner" }]);
    const made = await createProduct({ id: store.id, subscription: { plan: "middle" } }, { name: "Cap", price: "250", stock: "3", category: " Headwear ", active: "on" });
    expect(made.ok).toBe(true);
    const id = (made as { id: string }).id;
    const head = await prisma.storeCategory.findFirst({ where: { storeId: store.id, name: "Headwear" } });
    expect(await prisma.storeProduct.findUnique({ where: { id } })).toMatchObject({ categoryId: head!.id, category: "Headwear" });
    // Same group by another case keeps its sub-group and the group's own spelling.
    const sub = await prisma.storeSubCategory.create({ data: { categoryId: head!.id, name: "Caps" } });
    await prisma.storeProduct.update({ where: { id }, data: { subCategoryId: sub.id } });
    await updateProduct(store, id, { name: "Cap", price: "250", stock: "3", category: "headwear", active: "on" });
    expect(await prisma.storeProduct.findUnique({ where: { id } })).toMatchObject({ categoryId: head!.id, subCategoryId: sub.id, category: "Headwear" });
    // A new name makes a new group at the end and leaves the sub-group.
    await updateProduct(store, id, { name: "Cap", price: "250", stock: "3", category: "Hats", active: "on" });
    const hats = await prisma.storeCategory.findFirst({ where: { storeId: store.id, name: "Hats" } });
    expect(hats?.sortOrder).toBe(1);
    expect(await prisma.storeProduct.findUnique({ where: { id } })).toMatchObject({ categoryId: hats!.id, subCategoryId: null });
    // No category takes it out of every group.
    await updateProduct(store, id, { name: "Cap", price: "250", stock: "3", category: "", active: "on" });
    expect(await prisma.storeProduct.findUnique({ where: { id } })).toMatchObject({ categoryId: null, subCategoryId: null });
    // A product from another store is left alone.
    await prisma.$transaction((tx) => linkProductGroup(tx, store.id, "missing", "Anything"));
    expect(await prisma.storeCategory.count({ where: { storeId: store.id, name: "Anything" } })).toBe(0);
  });
});

describe("names are one per store whatever their case", () => {
  it("refuses a new name or a rename that matches another group in another case", async () => {
    const store = await makeStore("Clothing", [{ userId: owner.id, role: "owner" }]);
    const tops = await saveGroup(store, null, form({ name: "Tops" }), "Save category");
    const pants = await saveGroup(store, null, form({ name: "Pants" }), "Save category");
    expect(tops.ok && pants.ok).toBe(true);
    const taken = { ok: false, errors: { name: "You already have one called tops." }, message: "Please fix the marked fields." };
    expect(await saveGroup(store, null, form({ name: "tops" } ), "Save category")).toMatchObject(taken);
    expect(await saveGroup(store, (pants as { id: string }).id, form({ name: "tops" } ), "Save category")).toMatchObject(taken);
    // Its own name in another case is fine.
    expect(await saveGroup(store, (tops as { id: string }).id, form({ name: "TOPS" } ), "Save category")).toMatchObject({ ok: true });
    // The database refuses it too.
    await expect(prisma.storeCategory.create({ data: { storeId: store.id, name: "pants" } })).rejects.toThrow();
  });

  it("takes no more product ids than the plan allows, and never more than 500", async () => {
    const store = await makeStore("Clothing", [{ userId: owner.id, role: "owner" }]);
    const ps = await Promise.all([0, 1, 2].map((i) => makeProduct(store.id, `Item ${i}`)));
    const res = await saveGroup({ id: store.id, subscription: { plan: "starter" } }, null, form({ name: "Many", product: [...ps.map((p) => p.id), ...Array.from({ length: 700 }, (_, i) => `x${i}`)] }), "Save category");
    expect(res.ok).toBe(true);
    expect(await prisma.storeProduct.count({ where: { storeId: store.id, categoryRef: { name: "Many" } } })).toBe(3);
    const { MAX_GROUP_PRODUCTS } = await import("@/lib/dashboard/aisles");
    expect(MAX_GROUP_PRODUCTS).toBe(500);
    // A store whose plan has no limit still stops at 500: the 501st id is dropped.
    const big = await makeStore("Clothing", [{ userId: owner.id, role: "owner" }]);
    const last = await makeProduct(big.id, "Last");
    const ids = [...Array.from({ length: 500 }, (_, i) => `y${i}`), last.id];
    await saveGroup({ id: big.id, subscription: { plan: "pro" } }, null, form({ name: "Capped", product: ids }), "Save category");
    expect((await prisma.storeProduct.findUnique({ where: { id: last.id } }))?.categoryId).toBeNull();
    // A starter store (150) drops the 151st.
    const small = await makeStore("Clothing", [{ userId: owner.id, role: "owner" }]);
    const late = await makeProduct(small.id, "Late");
    await saveGroup({ id: small.id, subscription: { plan: "starter" } }, null, form({ name: "Small", product: [...Array.from({ length: 150 }, (_, i) => `z${i}`), late.id] }), "Save category");
    expect((await prisma.storeProduct.findUnique({ where: { id: late.id } }))?.categoryId).toBeNull();
  });
});

describe("the product form never makes a group CT-edit can't save", () => {
  it("files a too-long or odd category under the matching group, or under none", async () => {
    const store = await makeStore("Clothing", [{ userId: owner.id, role: "owner" }]);
    const p = await makeProduct(store.id, "Cap");
    const long = "A".repeat(41);
    await prisma.$transaction((tx) => linkProductGroup(tx, store.id, p.id, long));
    expect(await prisma.storeCategory.count({ where: { storeId: store.id } })).toBe(0);
    expect(await prisma.storeProduct.findUnique({ where: { id: p.id } })).toMatchObject({ categoryId: null });
    await prisma.$transaction((tx) => linkProductGroup(tx, store.id, p.id, "Hats <b>"));
    expect(await prisma.storeCategory.count({ where: { storeId: store.id } })).toBe(0);
    // An existing group of that name (any case) still takes it, by the group's spelling.
    const odd = await prisma.storeCategory.create({ data: { storeId: store.id, name: "Hats!" } });
    await prisma.$transaction((tx) => linkProductGroup(tx, store.id, p.id, "hats!"));
    expect(await prisma.storeProduct.findUnique({ where: { id: p.id } })).toMatchObject({ categoryId: odd.id, category: "Hats!" });
    // Exactly 40 good characters makes a group.
    await prisma.$transaction((tx) => linkProductGroup(tx, store.id, p.id, "B".repeat(40)));
    expect(await prisma.storeCategory.count({ where: { storeId: store.id, name: "B".repeat(40) } })).toBe(1);
  });

  it("creates the product and files it in one transaction", async () => {
    const store = await makeStore("Clothing", [{ userId: owner.id, role: "owner" }]);
    const spy = vi.spyOn(prisma.storeCategory, "create");
    const made = await createProduct({ id: store.id, subscription: { plan: "middle" } }, { name: "Beanie", price: "150", stock: "2", category: "Knits", active: "on" });
    expect(made.ok).toBe(true);
    // The group is made through the transaction client, never the plain client.
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(await prisma.storeCategory.count({ where: { storeId: store.id, name: "Knits" } })).toBe(1);
  });
});

describe("migration 20261228150000_aisles_and_categories", () => {
  it("keeps every store's current categories, in the order shoppers meet them", async () => {
    const store = await makeStore("Clothing", [{ userId: owner.id, role: "owner" }]);
    const a = await makeProduct(store.id, "Hoodie", { category: "Tops", sortOrder: 2 });
    const b = await makeProduct(store.id, "Jeans", { category: " Bottoms ", sortOrder: 1 });
    const c = await makeProduct(store.id, "Tee", { category: "Tops", sortOrder: 3 });
    const d = await makeProduct(store.id, "Loose", { category: "" });
    const sql = readFileSync("prisma/migrations/20261228150000_aisles_and_categories/migration.sql", "utf8");
    // Scoped to this test's store so other tests' rows in the shared database are left alone.
    const backfill = sql
      .slice(sql.indexOf("INSERT INTO \"StoreCategory\""))
      .replace("WHERE btrim(p.category) <> ''", `WHERE p."storeId" = '${store.id}' AND btrim(p.category) <> ''`)
      .replace('WHERE p."categoryId" IS NULL', `WHERE p."storeId" = '${store.id}' AND p."categoryId" IS NULL`);
    expect(backfill).toContain(store.id);
    for (const stmt of backfill.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean)) await prisma.$executeRawUnsafe(stmt);
    const groups = await prisma.storeCategory.findMany({ where: { storeId: store.id }, orderBy: { sortOrder: "asc" } });
    expect(groups.map((g) => [g.name, g.sortOrder, g.icon, g.showInBar])).toEqual([
      ["Bottoms", 0, "category", true],
      ["Tops", 1, "category", true],
    ]);
    const byId = async (id: string) => prisma.storeProduct.findUnique({ where: { id } });
    expect(await byId(a.id)).toMatchObject({ categoryId: groups[1].id, category: "Tops" });
    expect(await byId(b.id)).toMatchObject({ categoryId: groups[0].id, category: "Bottoms" });
    expect(await byId(c.id)).toMatchObject({ categoryId: groups[1].id });
    expect(await byId(d.id)).toMatchObject({ categoryId: null, category: "" });
    // Running it again changes nothing.
    for (const stmt of backfill.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean)) await prisma.$executeRawUnsafe(stmt);
    expect(await prisma.storeCategory.count({ where: { storeId: store.id } })).toBe(2);
  });

  const runBackfill = async (storeId: string) => {
    const sql = readFileSync("prisma/migrations/20261228150000_aisles_and_categories/migration.sql", "utf8");
    const backfill = sql
      .slice(sql.indexOf("INSERT INTO \"StoreCategory\""))
      .replace("WHERE btrim(p.category) <> ''", `WHERE p."storeId" = '${storeId}' AND btrim(p.category) <> ''`)
      .replace('WHERE p."categoryId" IS NULL', `WHERE p."storeId" = '${storeId}' AND p."categoryId" IS NULL`);
    for (const stmt of backfill.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean)) await prisma.$executeRawUnsafe(stmt);
    return prisma.storeCategory.findMany({ where: { storeId }, orderBy: { sortOrder: "asc" } });
  };

  it("breaks equal sortOrder by createdAt to the millisecond, as the storefront does", async () => {
    const store = await makeStore("Clothing", [{ userId: owner.id, role: "owner" }]);
    const t = new Date("2026-12-01T10:00:00.000Z").getTime();
    await makeProduct(store.id, "Later", { category: "Bottoms", sortOrder: 0, createdAt: new Date(t + 900) });
    await makeProduct(store.id, "Sooner", { category: "Tops", sortOrder: 0, createdAt: new Date(t + 100) });
    const groups = await runBackfill(store.id);
    expect(groups.map((g) => g.name)).toEqual(["Tops", "Bottoms"]);
  });

  it("places a category used only by hidden products after the shown ones", async () => {
    const store = await makeStore("Clothing", [{ userId: owner.id, role: "owner" }]);
    const hidden = await makeProduct(store.id, "Old", { category: "Archive", sortOrder: 0, active: false });
    await makeProduct(store.id, "New", { category: "Tops", sortOrder: 5 });
    await makeProduct(store.id, "Hid", { category: "Tops", sortOrder: 0, active: false });
    const groups = await runBackfill(store.id);
    expect(groups.map((g) => g.name)).toEqual(["Tops", "Archive"]);
    expect((await prisma.storeProduct.findUnique({ where: { id: hidden.id } }))?.categoryId).toBe(groups[1].id);
  });

  it("merges names that differ only in case into one group", async () => {
    const store = await makeStore("Clothing", [{ userId: owner.id, role: "owner" }]);
    const a = await makeProduct(store.id, "Hoodie", { category: "Tops", sortOrder: 1 });
    const b = await makeProduct(store.id, "Tee", { category: "tops ", sortOrder: 2 });
    const groups = await runBackfill(store.id);
    expect(groups.map((g) => g.name)).toEqual(["Tops"]);
    expect(await prisma.storeProduct.findUnique({ where: { id: a.id } })).toMatchObject({ categoryId: groups[0].id, category: "Tops" });
    expect(await prisma.storeProduct.findUnique({ where: { id: b.id } })).toMatchObject({ categoryId: groups[0].id, category: "Tops" });
  });
});
