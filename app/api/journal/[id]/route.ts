// Sir Miyaki — Journal article reader endpoint (spec 0006).
// GET /api/journal/:id → Article (with full `body`); 404 if missing.

import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/http";
import { serializeArticle } from "@/lib/journal";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const article = await prisma.article.findUnique({ where: { id } });

  if (!article) {
    return fail("NOT_FOUND", `Article "${id}" not found`, 404);
  }

  return ok(serializeArticle(article));
}
