// Sir Miyaki — Journal feed endpoint (spec 0006).
// GET /api/journal?category=  → Article[]  (SM_API.getArticles shape).
// Mirrors the prototype's filter: "All"/absent returns every article, else the
// feed is narrowed to a single category. Body is omitted from the feed (the
// reader fetches it via /api/journal/:id).

import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/http";
import { ArticleQuerySchema } from "@/lib/schemas";
import { categoryToEnum, serializeArticle } from "@/lib/journal";

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("category");
  const parsed = ArticleQuerySchema.safeParse(
    raw === null ? {} : { category: raw }
  );

  if (!parsed.success) {
    return fail(
      "VALIDATION",
      "Invalid query parameters",
      400,
      parsed.error.flatten()
    );
  }

  const { category } = parsed.data;
  const where =
    !category || category === "All"
      ? {}
      : { category: categoryToEnum(category) };

  const articles = await prisma.article.findMany({
    where,
    orderBy: { date: "desc" },
  });

  return ok(
    articles.map((a) => {
      const { body, ...rest } = serializeArticle(a);
      void body;
      return rest;
    })
  );
}
