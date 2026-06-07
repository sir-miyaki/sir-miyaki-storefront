// Sir Miyaki — Product detail endpoint (spec 0004).
// GET /api/products/:id  → Product (with variants[]); 404 if missing.
// Maps to SM_API.getProduct(id) at SM_CONFIG.api.product.
//
// Returns the full §1 Product shape including per-size `variants[]` (the PDP
// needs size-level stock for the crossed-out / "Only N left" treatment). The
// product-level `soldOut` is recomputed from variants (all sizes at 0 → soldOut,
// rule §3.4) rather than trusting the stored flag. `compareAt`/`price` are both
// kept for the sale strike-through (rule §5).

import prisma from "@/lib/db";
import { ok, fail } from "@/lib/http";
import { isProductSoldOut } from "@/lib/stock";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      variants: {
        select: { id: true, size: true, stock: true, sku: true },
      },
    },
  });

  if (!product) {
    return fail("NOT_FOUND", `Product "${id}" not found.`, 404);
  }

  // Recompute soldOut from variant stock (don't trust the stored flag alone).
  return ok({ ...product, soldOut: isProductSoldOut(product.variants) });
}
