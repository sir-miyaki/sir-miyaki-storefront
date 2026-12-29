// A store's products. Every query is scoped by storeId, so a product id from
// another store simply isn't found.
import { backInStockAfterSave } from "@/lib/shop/restock";
import { dropUnusedPhotos } from "./product-photos";
import { Prisma, type Store, type StoreSubscription } from "@prisma/client";
import { prisma } from "@/lib/db";
import { planInForce } from "@/lib/plan-change-words";
import { slugify } from "@/lib/routes";
import { linkProductGroup } from "./aisles";
import { checked, echo, httpsProblem, parseRandToCents, str, type FormState, type Raw } from "./forms";
import { photoIdOf } from "./photo-check";

/** A photo address: an https one, or a photo uploaded to this site
 *  (/api/product-photos/<id>; the save checks it is this store's). */
function photoProblem(url: string): string | null {
  return photoIdOf(url) ? null : httpsProblem(url);
}

type StoreRef = Pick<Store, "id"> & { subscription: (Pick<StoreSubscription, "plan"> & Partial<Pick<StoreSubscription, "nextPlan" | "nextPlanFrom">>) | null };

export const MAX_PRICE_CENTS = 100_000_000; // R1,000,000
export const MAX_STOCK = 100_000;
export const MAX_SIZES = 20;
export const MAX_GALLERY = 8;
export const MAX_TAG = 20;

/** A size label: letters, digits, spaces and . / + - only, up to 12 characters (as in a shopper's cart). */
const SIZE_LABEL_RE = /^[A-Za-z0-9./+-](?:[A-Za-z0-9 ./+-]{0,10}[A-Za-z0-9./+-])?$/;
const TAG_RE = /^[\p{L}\p{N} .'&!-]*$/u;

export interface SizeInput {
  label: string;
  stock: number;
}

export interface ProductInput {
  name: string;
  description: string;
  category: string;
  priceCents: number;
  compareAtCents: number | null;
  imageUrl: string | null;
  hoverImageUrl: string | null;
  galleryUrls: string[];
  /** A short label on the product's photo, like New or Limited; "" for none. */
  tag: string;
  /** For a product sold in sizes, the total of its sizes' stock. */
  stock: number;
  active: boolean;
  /** Sizes in picker order with their own stock; empty for a product without sizes. */
  sizes: SizeInput[];
}

/** "M: 4" per line -> sizes, or what is wrong. */
export function parseSizes(text: string): { ok: true; sizes: SizeInput[] } | { ok: false; error: string } {
  const sizes: SizeInput[] = [];
  const seen = new Set<string>();
  const rows = text
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter(Boolean);
  if (rows.length > MAX_SIZES) return { ok: false, error: `Add up to ${MAX_SIZES} sizes.` };
  for (const row of rows) {
    const m = /^(.+?)\s*[:=]\s*(\d{1,6})$/.exec(row);
    if (!m) return { ok: false, error: `Write each size on its own line with its stock, like "M: 4". Check "${row.slice(0, 30)}".` };
    const label = m[1].trim();
    const stock = Number(m[2]);
    if (!SIZE_LABEL_RE.test(label)) {
      return { ok: false, error: `Size names use letters, numbers, spaces and . / + - only, up to 12 characters. Check "${label.slice(0, 30)}".` };
    }
    if (stock > MAX_STOCK) return { ok: false, error: `Stock for ${label} must be from 0 to ${MAX_STOCK.toLocaleString("en-ZA")}.` };
    if (seen.has(label.toLowerCase())) return { ok: false, error: `${label} is listed twice.` };
    seen.add(label.toLowerCase());
    sizes.push({ label, stock });
  }
  return { ok: true, sizes };
}

/** Sizes -> the form's text ("M: 4" per line). */
export function sizesToText(sizes: SizeInput[]): string {
  return sizes.map((s) => `${s.label}: ${s.stock}`).join("\n");
}

/** Checks a product form. Returns the clean values or what is wrong. */
export function parseProduct(raw: Raw): { ok: true; data: ProductInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const name = str(raw, "name");
  if (name.length < 1) errors.name = "Give the product a name.";
  else if (name.length > 120) errors.name = "Keep the name under 120 characters.";

  const description = str(raw, "description");
  if (description.length > 4000) errors.description = "Keep the description under 4,000 characters.";

  const category = str(raw, "category");
  if (category.length > 60) errors.category = "Keep the category under 60 characters.";

  const priceCents = parseRandToCents(str(raw, "price"));
  if (priceCents === null) errors.price = 'Enter the price in rand, like 250 or 250.50.';
  else if (priceCents < 100) errors.price = "The price must be at least R1.";
  else if (priceCents > MAX_PRICE_CENTS) errors.price = "That price is too high.";

  let compareAtCents: number | null = null;
  const compareText = str(raw, "compareAt");
  if (compareText) {
    compareAtCents = parseRandToCents(compareText);
    if (compareAtCents === null) errors.compareAt = "Enter the price in rand, like 300 or 300.50.";
    else if (compareAtCents > MAX_PRICE_CENTS) errors.compareAt = "That price is too high.";
    else if (priceCents !== null && compareAtCents <= priceCents) {
      errors.compareAt = "The was-price must be higher than the price.";
    }
  }

  const imageText = str(raw, "imageUrl");
  const imageUrl = imageText || null;
  if (imageUrl) {
    const problem = photoProblem(imageUrl);
    if (problem) errors.imageUrl = problem;
  }

  const hoverText = str(raw, "hoverImageUrl");
  const hoverImageUrl = hoverText || null;
  if (hoverImageUrl) {
    const problem = photoProblem(hoverImageUrl);
    if (problem) errors.hoverImageUrl = problem;
  }

  const galleryUrls = str(raw, "galleryUrls")
    .split(/\r?\n/)
    .map((u) => u.trim())
    .filter(Boolean);
  if (galleryUrls.length > MAX_GALLERY) errors.galleryUrls = `Add up to ${MAX_GALLERY} more photos.`;
  else {
    for (const url of galleryUrls) {
      const problem = photoProblem(url);
      if (problem) {
        errors.galleryUrls = `Each photo needs its own line. ${problem}`;
        break;
      }
    }
  }

  const tag = str(raw, "tag");
  if (tag.length > MAX_TAG) errors.tag = `Keep the label under ${MAX_TAG} characters.`;
  else if (!TAG_RE.test(tag)) errors.tag = "Use letters, numbers and spaces in the label.";

  const sizeResult = parseSizes(str(raw, "sizes"));
  const sizes = sizeResult.ok ? sizeResult.sizes : [];
  if (!sizeResult.ok) errors.sizes = sizeResult.error;

  let stock = 0;
  if (sizes.length > 0) {
    // A product sold in sizes: its stock is the total of its sizes.
    stock = sizes.reduce((sum, z) => sum + z.stock, 0);
    if (stock > MAX_STOCK) errors.sizes = `The sizes add up to more than ${MAX_STOCK.toLocaleString("en-ZA")}.`;
  } else {
    const stockText = str(raw, "stock") || "0";
    if (!/^\d{1,6}$/.test(stockText) || Number(stockText) > MAX_STOCK) {
      errors.stock = `Enter a whole number from 0 to ${MAX_STOCK.toLocaleString("en-ZA")}.`;
    } else {
      stock = Number(stockText);
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: {
      name,
      description,
      category,
      priceCents: priceCents!,
      compareAtCents,
      imageUrl,
      hoverImageUrl,
      galleryUrls,
      tag,
      stock,
      active: checked(raw, "active"),
      sizes,
    },
  };
}

export function listProducts(storeId: string) {
  return prisma.storeProduct.findMany({
    where: { storeId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    take: 1000,
  });
}

export function getProduct(storeId: string, id: string) {
  return prisma.storeProduct.findFirst({
    where: { id, storeId },
    include: { sizes: { select: { label: true, stock: true }, orderBy: [{ sortOrder: "asc" }, { label: "asc" }] } },
  });
}

/** The size rows to create for a product, in the order the owner wrote them. */
function sizeRows(sizes: SizeInput[]) {
  return sizes.map((z, i) => ({ label: z.label, stock: z.stock, sortOrder: i }));
}

/** A slug for the product, unique within its store. */
export async function uniqueProductSlug(storeId: string, name: string): Promise<string> {
  const base = (slugify(name) || "product").slice(0, 34).replace(/-+$/g, "") || "product";
  const taken = new Set(
    (
      await prisma.storeProduct.findMany({
        where: { storeId, slug: { startsWith: base } },
        select: { slug: true },
      })
    ).map((p) => p.slug),
  );
  if (!taken.has(base)) return base;
  for (let i = 2; i < 10_000; i++) {
    const candidate = `${base}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export type ProductResult = { ok: true; id: string } | ({ ok: false } & FormState);

export async function createProduct(store: StoreRef, raw: Raw): Promise<ProductResult> {
  const values = echo(raw);
  const parsed = parseProduct(raw);
  if (!parsed.ok) return { ok: false, errors: parsed.errors, values, message: "Please fix the marked fields." };

  const plan = planInForce(store.subscription);
  if (plan.productLimit !== null) {
    const count = await prisma.storeProduct.count({ where: { storeId: store.id } });
    if (count >= plan.productLimit) {
      return {
        ok: false,
        values,
        message: `Your ${plan.name} plan allows up to ${plan.productLimit} products. Remove one or move to a bigger plan to add more.`,
      };
    }
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const slug = await uniqueProductSlug(store.id, parsed.data.name);
    try {
      const { sizes, ...fields } = parsed.data;
      // The product and its aisle or category (CT-list) are saved together.
      const created = await prisma.$transaction(async (tx) => {
        const made = await tx.storeProduct.create({
          data: { ...fields, slug, storeId: store.id, sizes: { create: sizeRows(sizes) } },
        });
        await linkProductGroup(tx, store.id, made.id, fields.category);
        return made;
      });
      return { ok: true, id: created.id };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") continue;
      throw err;
    }
  }
  return { ok: false, values, message: "Something went wrong saving the product. Please try again." };
}

/**
 * Stock as the edit form showed it when it opened. With it, a save changes
 * only the stock the owner changed: an order that took stock while the form
 * was open is never undone.
 */
export type StockBase = { sizes: SizeInput[]; stock: number };

/** The hidden "as loaded" fields of the edit form, or null when absent or not readable. */
export function parseStockBase(sizesText: string, stockText: string): StockBase | null {
  const sizes = parseSizes(sizesText);
  if (!sizes.ok) return null;
  const t = stockText.trim() || "0";
  if (!/^\d{1,6}$/.test(t)) return null;
  return { sizes: sizes.sizes, stock: Number(t) };
}

/**
 * The sizes to keep, from what the owner sent, what the form showed and what is
 * saved now. A size the owner left as it was keeps its live stock (and stays
 * gone if it went); a size whose number the owner changed, or newly ticked,
 * takes the owner's number; a size the owner unticked goes; a size added
 * elsewhere meanwhile stays.
 */
export function mergeSizes(sent: SizeInput[], base: SizeInput[], live: SizeInput[]): SizeInput[] {
  const was = new Map(base.map((z) => [z.label, z.stock]));
  const now = new Map(live.map((z) => [z.label, z.stock]));
  const out: SizeInput[] = [];
  for (const z of sent) {
    const before = was.get(z.label);
    if (before === undefined || before !== z.stock) out.push(z);
    else if (now.has(z.label)) out.push({ label: z.label, stock: now.get(z.label)! });
  }
  const sentLabels = new Set(sent.map((z) => z.label));
  for (const z of live) if (!sentLabels.has(z.label) && !was.has(z.label)) out.push(z);
  return out;
}

/** Saves changes. The product's address (slug) stays the same so shared links keep working. */
export async function updateProduct(store: Pick<Store, "id">, id: string, raw: Raw, base: StockBase | null = null): Promise<ProductResult> {
  const values = echo(raw);
  const parsed = parseProduct(raw);
  if (!parsed.ok) return { ok: false, errors: parsed.errors, values, message: "Please fix the marked fields." };
  const { sizes: sent, ...fields } = parsed.data;
  // The product and its sizes change together, so stock never disagrees with its sizes.
  const found = await prisma.$transaction(async (tx) => {
    // Lock the product and its sizes so an order can't take stock between this read and the write.
    const locked = await tx.$queryRaw<{ stock: number }[]>`
      SELECT "stock" FROM "StoreProduct" WHERE "id" = ${id} AND "storeId" = ${store.id} FOR UPDATE`;
    if (locked.length === 0) return null;
    let sizes = sent;
    let stock = fields.stock;
    if (base) {
      const live = await tx.$queryRaw<{ label: string; stock: number }[]>`
        SELECT "label", "stock" FROM "StoreProductSize" WHERE "productId" = ${id}
        ORDER BY "sortOrder" ASC, "label" ASC FOR UPDATE`;
      sizes = mergeSizes(sent, base.sizes, live);
      if (sizes.length > 0) stock = sizes.reduce((sum, z) => sum + z.stock, 0);
      // A product with no sizes whose Stock box the owner left alone keeps its live stock.
      else if (base.sizes.length === 0 && stock === base.stock) stock = locked[0].stock;
      // Every size the owner left alone was taken off meanwhile: nothing is left to sell.
      else if (sent.length > 0) stock = 0;
      if (stock > MAX_STOCK) stock = MAX_STOCK;
    }
    await tx.storeProduct.updateMany({ where: { id, storeId: store.id }, data: { ...fields, stock } });
    await tx.storeProductSize.deleteMany({ where: { productId: id } });
    if (sizes.length > 0) {
      await tx.storeProductSize.createMany({ data: sizeRows(sizes).map((r) => ({ ...r, productId: id })) });
    }
    await linkProductGroup(tx, store.id, id, fields.category);
    return { before: locked[0].stock, after: stock };
  });
  if (!found) return { ok: false, values, message: "That product isn't in this store." };
  // Back from sold out: everyone who asked gets their one email (EM-back-in-stock).
  if (found.before <= 0 && found.after > 0) await backInStockAfterSave(store.id, id);
  return { ok: true, id };
}

export async function setProductActive(store: Pick<Store, "id">, id: string, active: boolean): Promise<boolean> {
  const res = await prisma.storeProduct.updateMany({ where: { id, storeId: store.id }, data: { active } });
  return res.count > 0;
}

export async function deleteProduct(store: Pick<Store, "id">, id: string): Promise<boolean> {
  const before = await prisma.storeProduct.findFirst({
    where: { id, storeId: store.id },
    select: { imageUrl: true, hoverImageUrl: true, galleryUrls: true },
  });
  const res = await prisma.storeProduct.deleteMany({ where: { id, storeId: store.id } });
  // Its uploaded photos go too, unless another of the store's products shows them.
  if (res.count > 0 && before) await dropUnusedPhotos(store.id, [before.imageUrl, before.hoverImageUrl, ...before.galleryUrls]);
  return res.count > 0;
}
