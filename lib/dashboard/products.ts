// A store's products. Every query is scoped by storeId, so a product id from
// another store simply isn't found.
import { Prisma, type Store, type StoreSubscription } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getPlan } from "@/lib/plans";
import { slugify } from "@/lib/routes";
import { checked, echo, httpsProblem, parseRandToCents, str, type FormState, type Raw } from "./forms";

type StoreRef = Pick<Store, "id"> & { subscription: Pick<StoreSubscription, "plan"> | null };

export const MAX_PRICE_CENTS = 100_000_000; // R1,000,000
export const MAX_STOCK = 100_000;

export interface ProductInput {
  name: string;
  description: string;
  category: string;
  priceCents: number;
  compareAtCents: number | null;
  imageUrl: string | null;
  stock: number;
  active: boolean;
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
    const problem = httpsProblem(imageUrl);
    if (problem) errors.imageUrl = problem;
  }

  const stockText = str(raw, "stock") || "0";
  let stock = 0;
  if (!/^\d{1,6}$/.test(stockText) || Number(stockText) > MAX_STOCK) {
    errors.stock = `Enter a whole number from 0 to ${MAX_STOCK.toLocaleString("en-ZA")}.`;
  } else {
    stock = Number(stockText);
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
      stock,
      active: checked(raw, "active"),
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
  return prisma.storeProduct.findFirst({ where: { id, storeId } });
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

  const plan = getPlan(store.subscription?.plan);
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
      const created = await prisma.storeProduct.create({ data: { ...parsed.data, slug, storeId: store.id } });
      return { ok: true, id: created.id };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") continue;
      throw err;
    }
  }
  return { ok: false, values, message: "Something went wrong saving the product. Please try again." };
}

/** Saves changes. The product's address (slug) stays the same so shared links keep working. */
export async function updateProduct(store: Pick<Store, "id">, id: string, raw: Raw): Promise<ProductResult> {
  const values = echo(raw);
  const parsed = parseProduct(raw);
  if (!parsed.ok) return { ok: false, errors: parsed.errors, values, message: "Please fix the marked fields." };
  const res = await prisma.storeProduct.updateMany({ where: { id, storeId: store.id }, data: parsed.data });
  if (res.count === 0) return { ok: false, values, message: "That product isn't in this store." };
  return { ok: true, id };
}

export async function setProductActive(store: Pick<Store, "id">, id: string, active: boolean): Promise<boolean> {
  const res = await prisma.storeProduct.updateMany({ where: { id, storeId: store.id }, data: { active } });
  return res.count > 0;
}

export async function deleteProduct(store: Pick<Store, "id">, id: string): Promise<boolean> {
  const res = await prisma.storeProduct.deleteMany({ where: { id, storeId: store.id } });
  return res.count > 0;
}
