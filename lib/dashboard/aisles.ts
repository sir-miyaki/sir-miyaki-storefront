// A store's aisles (Grocery) or categories (every other store) for the owner
// screens CT-list, CT-edit, CT-saved, CT-product and CT-list-categories.
// Every query is scoped by the store's id, so an id from another store is
// simply not found. A product's `category` text keeps its group's name, so
// the storefront reads it exactly as before.
import { Prisma, type Store } from "@prisma/client";
import { prisma } from "@/lib/db";
import { isGroupIcon, iconChoices } from "./aisle-words";
import type { FormState } from "./forms";
import { planInForce } from "@/lib/plan-change-words";

export const MAX_GROUPS = 60;
export const MAX_SUBS = 20;
export const MAX_GROUP_NAME = 40;
/** The most product ids one save of CT-edit takes, before the plan's own limit. */
export const MAX_GROUP_PRODUCTS = 500;
const NAME_RE = /^[\p{L}\p{N} .,'&()/+-]+$/u;

type StoreRef = Pick<Store, "id">;

export interface GroupRow {
  id: string;
  name: string;
  icon: string;
  showInBar: boolean;
  subs: { id: string; name: string }[];
  products: number;
}

/** The store's groups in shoppers' order, each with its sub-groups and product count. */
export async function listGroups(store: StoreRef): Promise<GroupRow[]> {
  const rows = await prisma.storeCategory.findMany({
    where: { storeId: store.id },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: { subs: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }, _count: { select: { products: true } } },
  });
  return rows.map((r) => ({ id: r.id, name: r.name, icon: r.icon, showInBar: r.showInBar, subs: r.subs, products: r._count.products }));
}

export async function getGroup(store: StoreRef, id: string): Promise<GroupRow | null> {
  if (typeof id !== "string" || id.length > 40) return null;
  const all = await listGroups(store);
  return all.find((g) => g.id === id) ?? null;
}

export interface GroupProduct {
  id: string;
  name: string;
  categoryId: string | null;
  /** The group's name, for "· in Pantry". */
  categoryName: string;
  subName: string;
}

/** Every product of the store, for "Products in this aisle". */
export async function groupProducts(store: StoreRef): Promise<GroupProduct[]> {
  const rows = await prisma.storeProduct.findMany({
    where: { storeId: store.id },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, name: true, categoryId: true, categoryRef: { select: { name: true } }, subCategory: { select: { name: true } } },
  });
  return rows.map((r) => ({ id: r.id, name: r.name, categoryId: r.categoryId, categoryName: r.categoryRef?.name ?? "", subName: r.subCategory?.name ?? "" }));
}

/** Puts the groups in the order given. Ids that aren't the store's are ignored;
 *  groups left out keep their place after the ones given. */
export async function reorderGroups(store: StoreRef, ids: unknown): Promise<boolean> {
  if (!Array.isArray(ids) || ids.length > MAX_GROUPS || !ids.every((i) => typeof i === "string" && i.length <= 40)) return false;
  const current = await prisma.storeCategory.findMany({ where: { storeId: store.id }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } });
  const known = new Set(current.map((c) => c.id));
  const wanted = [...new Set(ids as string[])].filter((i) => known.has(i));
  const order = [...wanted, ...current.map((c) => c.id).filter((i) => !wanted.includes(i))];
  await prisma.$transaction(order.map((id, i) => prisma.storeCategory.updateMany({ where: { id, storeId: store.id }, data: { sortOrder: i } })));
  return true;
}

export interface GroupInput {
  name: string;
  icon: string;
  showInBar: boolean;
  subs: string[];
  productIds: string[];
}

/** CT-error: the field's words when the name is left empty. */
export const NAME_MISSING = "Add a name, like Fruit & veg.";
/** "Sold by" on CT-product (approved 28 Dec): saved per product. */
export const SOLD_BY = [
  { value: "each", label: "Each" },
  { value: "kilo", label: "By the kilo" },
  { value: "litre", label: "By the litre" },
] as const;

function nameProblem(name: string): string | null {
  if (!name) return NAME_MISSING;
  if (name.length > MAX_GROUP_NAME) return "Make this shorter.";
  if (!NAME_RE.test(name)) return "Use letters, numbers, spaces and . , ' & ( ) / + - only.";
  return null;
}

/** The form on CT-edit -> what to save, or what is wrong. `what` is "aisle" or "category". */
export function parseGroup(form: FormData): { ok: true; data: GroupInput } | { ok: false; errors: Record<string, string> } {
  const get = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v.trim() : "";
  };
  const errors: Record<string, string> = {};
  const name = get("name").replace(/\s+/g, " ");
  const bad = nameProblem(name);
  if (bad) errors.name = bad;
  const icon = get("icon");
  const subs: string[] = [];
  // A sub-aisle typed in CT-new's box but not yet added (or sent without scripts) is kept too.
  for (const line of [...get("subs").split("\n"), get("newSub")]) {
    const s = line.trim().replace(/\s+/g, " ");
    if (!s || subs.some((x) => x.toLowerCase() === s.toLowerCase())) continue;
    const p = nameProblem(s);
    if (p) {
      errors.subs = p;
      break;
    }
    subs.push(s);
  }
  if (subs.length > MAX_SUBS) errors.subs = `Add up to ${MAX_SUBS}.`;
  const productIds = [...new Set(form.getAll("product").filter((v): v is string => typeof v === "string" && v.length > 0 && v.length <= 40))].slice(0, 5000);
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { name, icon: isGroupIcon(icon) ? icon : iconChoices("")[0], showInBar: get("showInBar") !== "", subs, productIds } };
}

export type GroupResult = { ok: true; id: string } | ({ ok: false } & FormState);

/** Saves a group (a new one when id is null): its name, icon, place in the
 *  bar, sub-groups and which products sit in it. */
export async function saveGroup(store: StoreRef & { subscription?: { plan: string } | null }, id: string | null, form: FormData, save: string): Promise<GroupResult> {
  const parsed = parseGroup(form);
  const values = { name: String(form.get("name") ?? "").slice(0, 200), subs: String(form.get("subs") ?? "").slice(0, 2000) };
  if (!parsed.ok) {
    // CT-error draws the empty name; other mistakes keep the stand-in line.
    const message = parsed.errors.name === NAME_MISSING ? `Add a name, then press ${save} again.` : "Please fix the marked fields.";
    return { ok: false, errors: parsed.errors, values, message };
  }
  const d = parsed.data;
  // A store can't hold more products than its plan allows, so no save needs more ids.
  const limit = Math.min(planInForce(store.subscription).productLimit ?? MAX_GROUP_PRODUCTS, MAX_GROUP_PRODUCTS);
  d.productIds = d.productIds.slice(0, limit);
  const taken = () => ({ ok: false as const, errors: { name: `You already have one called ${d.name}.` }, values, message: "Please fix the marked fields." });
  try {
    const savedId = await prisma.$transaction(async (tx) => {
      let groupId: string;
      // Names are one per store whatever their case ("Tops" and "tops").
      const clash = await tx.storeCategory.findFirst({ where: { storeId: store.id, name: { equals: d.name, mode: "insensitive" }, ...(id === null ? {} : { NOT: { id } }) }, select: { id: true } });
      if (clash) return "taken";
      if (id === null) {
        const count = await tx.storeCategory.count({ where: { storeId: store.id } });
        if (count >= MAX_GROUPS) return "limit";
        const last = await tx.storeCategory.aggregate({ where: { storeId: store.id }, _max: { sortOrder: true } });
        const made = await tx.storeCategory.create({ data: { storeId: store.id, name: d.name, icon: d.icon, showInBar: d.showInBar, sortOrder: (last._max.sortOrder ?? -1) + 1 } });
        groupId = made.id;
      } else {
        const res = await tx.storeCategory.updateMany({ where: { id, storeId: store.id }, data: { name: d.name, icon: d.icon, showInBar: d.showInBar } });
        if (res.count === 0) return null;
        groupId = id;
      }
      // Sub-groups: keep the ones still named (so their products stay), drop the rest.
      const had = await tx.storeSubCategory.findMany({ where: { categoryId: groupId } });
      const keep = new Map(had.map((s) => [s.name.toLowerCase(), s]));
      await tx.storeSubCategory.deleteMany({ where: { categoryId: groupId, id: { notIn: had.filter((s) => d.subs.some((n) => n.toLowerCase() === s.name.toLowerCase())).map((s) => s.id) } } });
      for (const [i, n] of d.subs.entries()) {
        const old = keep.get(n.toLowerCase());
        if (old) await tx.storeSubCategory.update({ where: { id: old.id }, data: { name: n, sortOrder: i } });
        else await tx.storeSubCategory.create({ data: { categoryId: groupId, name: n, sortOrder: i } });
      }
      // Products: ticked ones move here (leaving their old sub-group); unticked ones leave.
      const ticked = d.productIds;
      await tx.storeProduct.updateMany({ where: { storeId: store.id, categoryId: groupId, id: { notIn: ticked } }, data: { categoryId: null, subCategoryId: null, category: "" } });
      await tx.storeProduct.updateMany({ where: { storeId: store.id, id: { in: ticked }, NOT: { categoryId: groupId } }, data: { categoryId: groupId, subCategoryId: null } });
      await tx.storeProduct.updateMany({ where: { storeId: store.id, id: { in: ticked }, categoryId: null }, data: { categoryId: groupId, subCategoryId: null } });
      // The storefront reads the name from each product.
      await tx.storeProduct.updateMany({ where: { storeId: store.id, categoryId: groupId }, data: { category: d.name } });
      return groupId;
    });
    if (savedId === "taken") return taken();
    if (savedId === "limit") return { ok: false, values, message: `A store can have up to ${MAX_GROUPS}.` };
    if (savedId === null) return { ok: false, values, message: "That isn't in this store." };
    return { ok: true, id: savedId };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return taken();
    throw err;
  }
}

/** The product's place on CT-product. */
export async function productPlace(store: StoreRef, id: string) {
  if (typeof id !== "string" || id.length > 40) return null;
  return prisma.storeProduct.findFirst({
    where: { id, storeId: store.id },
    select: { id: true, name: true, stock: true, active: true, categoryId: true, subCategoryId: true, soldBy: true, featured: true },
  });
}

/** Saves CT-product: the product's group, sub-group and "Popular this week". */
export async function saveProductPlace(store: StoreRef, id: string, form: FormData): Promise<FormState> {
  const get = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v.trim().slice(0, 40) : "";
  };
  const product = await productPlace(store, id);
  if (!product) return { ok: false, message: "That product isn't in this store." };
  const groupId = get("categoryId");
  const soldBy = SOLD_BY.find((o) => o.value === get("soldBy"))?.value ?? "each";
  const subId = get("subCategoryId");
  let group: { id: string; name: string } | null = null;
  let sub: string | null = null;
  if (groupId) {
    group = await prisma.storeCategory.findFirst({ where: { id: groupId, storeId: store.id }, select: { id: true, name: true } });
    if (!group) return { ok: false, message: "Choose one of your own." };
    if (subId) {
      const s = await prisma.storeSubCategory.findFirst({ where: { id: subId, categoryId: group.id }, select: { id: true } });
      sub = s?.id ?? null;
    }
  }
  await prisma.storeProduct.updateMany({
    where: { id: product.id, storeId: store.id },
    data: { categoryId: group?.id ?? null, subCategoryId: sub, category: group?.name ?? "", soldBy, featured: get("featured") !== "" },
  });
  return { ok: true };
}

/** Links a product saved through the product form to the group its category
 *  text names (in any case), making the group if the store has none by that
 *  name. A text CT-edit couldn't save as a name (too long, or other
 *  characters) makes no group: the product goes under the group of that name
 *  if one exists, or under none. Keeps the product's sub-group while its
 *  group stays the same. */
export async function linkProductGroup(tx: Prisma.TransactionClient, storeId: string, productId: string, category: string): Promise<void> {
  const name = category.trim().replace(/\s+/g, " ");
  const product = await tx.storeProduct.findFirst({ where: { id: productId, storeId }, select: { categoryId: true } });
  if (!product) return;
  const none = { categoryId: null, subCategoryId: null };
  if (!name) {
    await tx.storeProduct.updateMany({ where: { id: productId, storeId }, data: none });
    return;
  }
  // The unique index makes one match at most; the order keeps it certain.
  let group = await tx.storeCategory.findFirst({
    where: { storeId, name: { equals: name, mode: "insensitive" } },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    select: { id: true, name: true },
  });
  if (!group) {
    if (name.length > MAX_GROUP_NAME || !NAME_RE.test(name)) {
      await tx.storeProduct.updateMany({ where: { id: productId, storeId }, data: none });
      return;
    }
    const last = await tx.storeCategory.aggregate({ where: { storeId }, _max: { sortOrder: true } });
    group = await tx.storeCategory.create({ data: { storeId, name, sortOrder: (last._max.sortOrder ?? -1) + 1 }, select: { id: true, name: true } });
  }
  const same = product.categoryId === group.id;
  await tx.storeProduct.updateMany({
    where: { id: productId, storeId },
    data: same ? { category: group.name } : { categoryId: group.id, subCategoryId: null, category: group.name },
  });
}

/** CT-delete, "Delete aisle": the group and its sub-groups go; its products
 *  stay in the store without one (their category text is cleared, so the
 *  storefront agrees). Returns false when the id isn't the store's. */
export async function deleteGroup(store: StoreRef, id: string): Promise<boolean> {
  if (typeof id !== "string" || id.length > 40) return false;
  return prisma.$transaction(async (tx) => {
    const group = await tx.storeCategory.findFirst({ where: { id, storeId: store.id }, select: { id: true } });
    if (!group) return false;
    await tx.storeProduct.updateMany({ where: { storeId: store.id, categoryId: group.id }, data: { categoryId: null, subCategoryId: null, category: "" } });
    await tx.storeSubCategory.deleteMany({ where: { categoryId: group.id } });
    await tx.storeCategory.deleteMany({ where: { id: group.id, storeId: store.id } });
    return true;
  });
}

/** CT-delete, "Hide it instead": the group leaves the bar and keeps its products. */
export async function hideGroup(store: StoreRef, id: string): Promise<boolean> {
  if (typeof id !== "string" || id.length > 40) return false;
  const res = await prisma.storeCategory.updateMany({ where: { id, storeId: store.id }, data: { showInBar: false } });
  return res.count > 0;
}

/** Move up / Move down on a CT-list row: swaps the group with its neighbour. */
export async function moveGroup(store: StoreRef, id: string, dir: unknown): Promise<boolean> {
  if (typeof id !== "string" || id.length > 40 || (dir !== "up" && dir !== "down")) return false;
  const current = await prisma.storeCategory.findMany({ where: { storeId: store.id }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } });
  const ids = current.map((c) => c.id);
  const at = ids.indexOf(id);
  const to = dir === "up" ? at - 1 : at + 1;
  if (at < 0 || to < 0 || to >= ids.length) return false;
  [ids[at], ids[to]] = [ids[to], ids[at]];
  return reorderGroups(store, ids);
}
