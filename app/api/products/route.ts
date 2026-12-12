// Sir Miyaki — Products list endpoint (spec 0004).
// GET /api/products?category=&sort=&maxPrice=&inStock=  → Product[]
// Maps to SM_API.getProducts({ category }) at SM_CONFIG.api.products.
//
// Server-side rules (BACKEND.md §2/§3, mirroring designs/components/collection.jsx
// + data.jsx):
//   - category narrows by the canonical bucket (categoryOf): drop002|core|access;
//     "all"/absent returns everything.
//   - sort: featured (seed order) | newest | low | high | name.
//   - maxPrice: ceiling on integer ZAR price.
//   - inStock=true excludes soldOut products.
// Derived `soldOut` (all sizes at 0) is recomputed from variants and `compareAt`
// is kept for the sale strike-through (rule §5). Variants are NOT included in the
// list shape (PDP/getProduct carries them) — matching the prototype's card data.

import { NextRequest } from "next/server";
import prisma from "@/lib/db";
import { ok, fail } from "@/lib/http";
import { ProductQuerySchema } from "@/lib/schemas";
import { isProductSoldOut } from "@/lib/stock";
import { sortSizes } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  // Validate the query string with the 0011 product-query schema.
  const params = req.nextUrl.searchParams;
  const parsed = ProductQuerySchema.safeParse({
    category: params.get("category") ?? undefined,
    sort: params.get("sort") ?? undefined,
    maxPrice: params.get("maxPrice") ?? undefined,
    inStock: params.get("inStock") ?? undefined,
  });

  if (!parsed.success) {
    return fail(
      "VALIDATION",
      "Invalid product query.",
      400,
      parsed.error.flatten()
    );
  }

  const { category, sort, maxPrice, inStock } = parsed.data;

  // Recompute soldOut from variants server-side; never trust a stored flag alone.
  // Load variants (size/stock only) so we can derive soldOut, then strip them
  // from the list response.
  const rows = await prisma.product.findMany({
    where: {
      ...(category && category !== "all" ? { cat: category } : {}),
      ...(maxPrice != null ? { price: { lte: maxPrice } } : {}),
    },
    include: { variants: { select: { size: true, stock: true } } },
    // "featured" default → deterministic catalogue order (seed order p1..p9).
    orderBy: { id: "asc" },
  });

  let products = rows.map((p) => {
    const { variants, ...rest } = p;
    return {
      ...rest,
      // Sizes still in stock, so the shop can filter by size without variants[].
      sizes: sortSizes(variants.filter((v) => v.stock > 0).map((v) => v.size)),
      soldOut: isProductSoldOut(variants),
    };
  });

  // inStock=true excludes sold-out products (mirrors collection.jsx `avail`).
  if (inStock) {
    products = products.filter((p) => !p.soldOut);
  }

  // Sort: featured preserves catalogue (seed) order; others mirror collection.jsx.
  if (sort === "low") {
    products.sort((a, b) => a.price - b.price);
  } else if (sort === "high") {
    products.sort((a, b) => b.price - a.price);
  } else if (sort === "name") {
    products.sort((a, b) => a.name.localeCompare(b.name));
  } else if (sort === "newest") {
    products.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  return ok(products);
}
