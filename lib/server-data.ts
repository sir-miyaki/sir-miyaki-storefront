// Sir Miyaki — shared SERVER-SIDE data reads (spec 0023 integration).
//
// SERVER-ONLY. Imports prisma — never import this from a client component. The
// isomorphic seam (lib/sm-api.ts) loads it via dynamic import() only inside its
// `typeof window === "undefined"` branches, so it never reaches the client bundle.
//
// These functions return the EXACT same BACKEND.md §2 shapes the route handlers
// (app/api/**) return — derived from the same prisma rows + the same lib helpers
// (isProductSoldOut, serializeArticle) — so SSR and the client fetch() paths are
// indistinguishable to consumers. This is the "every screen renders from the DB"
// path: server components read the DB directly instead of self-HTTP-fetching.
//
// REGISTRATION: importing this module (for its side effect) registers the DB
// readers on globalThis.__SM_SERVER_DATA__, which the isomorphic seam
// (lib/sm-api) reads on the server. The root layout (a Server Component) imports
// it once. lib/sm-api itself never imports this module — nothing in the client
// graph reaches it — so prisma never enters the client bundle. (We omit the
// `server-only` marker so the Vitest transform can resolve the module graph;
// the import boundary above is the real safety guarantee.)

import type { Category } from "@prisma/client";
import { prisma } from "@/lib/db";
import { isProductSoldOut } from "@/lib/stock";
import { sortSizes } from "@/lib/catalog";
import { categoryToEnum, serializeArticle } from "@/lib/journal";
import type { SMProduct, SMArticle, SMDrop, SMServerData } from "@/lib/sm-api";

/** GET /api/products?category= — see app/api/products/route.ts. */
export async function readProducts({
  category,
}: { category?: string } = {}): Promise<SMProduct[]> {
  const rows = await prisma.product.findMany({
    where: category && category !== "all" ? { cat: category as Category } : {},
    include: { variants: { select: { size: true, stock: true } } },
    orderBy: { id: "asc" },
  });
  return rows.map((p) => {
    const { variants, ...rest } = p;
    return {
      ...rest,
      compareAt: rest.compareAt ?? undefined,
      hoverImage: rest.hoverImage ?? undefined,
      tag: rest.tag ?? undefined,
      tagTone: rest.tagTone ?? undefined,
      lowStock: rest.lowStock ?? undefined,
      type: rest.type ?? undefined,
      createdAt: rest.createdAt.toISOString(),
      sizes: sortSizes(variants.filter((v) => v.stock > 0).map((v) => v.size)),
      soldOut: isProductSoldOut(variants),
    } as SMProduct;
  });
}

/** GET /api/products/:id — see app/api/products/[id]/route.ts. */
export async function readProduct(id: string): Promise<SMProduct | null> {
  const product = await prisma.product.findUnique({
    where: { id },
    include: { variants: { select: { id: true, size: true, stock: true, sku: true } } },
  });
  if (!product) return null;
  const { ...rest } = product;
  return {
    ...rest,
    compareAt: rest.compareAt ?? undefined,
    hoverImage: rest.hoverImage ?? undefined,
    tag: rest.tag ?? undefined,
    tagTone: rest.tagTone ?? undefined,
    lowStock: rest.lowStock ?? undefined,
    type: rest.type ?? undefined,
    createdAt: rest.createdAt.toISOString(),
    soldOut: isProductSoldOut(product.variants),
  } as unknown as SMProduct;
}

/** GET /api/journal?category= — see app/api/journal/route.ts. */
export async function readArticles({
  category,
}: { category?: string } = {}): Promise<SMArticle[]> {
  const where =
    !category || category === "All" ? {} : { category: categoryToEnum(category) };
  const rows = await prisma.article.findMany({ where, orderBy: { date: "desc" } });
  return rows.map((a) => {
    const { body, ...rest } = serializeArticle(a);
    void body;
    return rest as SMArticle;
  });
}

/** GET /api/journal/:id — see app/api/journal/[id]/route.ts. */
export async function readArticle(id: string): Promise<SMArticle | null> {
  const a = await prisma.article.findUnique({ where: { id } });
  return a ? (serializeArticle(a) as SMArticle) : null;
}

/** GET /api/drops — see app/api/drops/route.ts. */
export async function readDrops(): Promise<SMDrop[]> {
  const drops = await prisma.drop.findMany({ orderBy: { n: "desc" } });
  return drops.map((d) => {
    const row: SMDrop = {
      id: d.id,
      n: d.n,
      title: d.title,
      status: d.status as SMDrop["status"],
      window: d.window,
      pieces: d.pieces,
      blurb: d.blurb,
      image: d.image,
    };
    if (d.target) row.target = d.target.getTime();
    return row;
  });
}

/* Register the readers on globalThis so the isomorphic seam (lib/sm-api) can
   reach them on the server without importing this server-only module. */
const registry: SMServerData = {
  readProducts,
  readProduct,
  readArticles,
  readArticle,
  readDrops,
};
(globalThis as Record<string, unknown>).__SM_SERVER_DATA__ = registry;
