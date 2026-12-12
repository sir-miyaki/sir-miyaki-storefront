// Sir Miyaki — Journal helpers (spec 0006).
// One place for the Article ↔ API mapping: the Prisma enum member `Drop002`
// is stored/displayed as "Drop 002" (data.jsx SM_JOURNAL_CATEGORIES), and the
// DB stores dates ISO but the prototype renders them as "02 Jun 2026".

import type { Article, ArticleCategory } from "@prisma/client";

/** Prisma enum member → contract/display category string. */
export function categoryToDisplay(category: ArticleCategory): string {
  return category === "Drop002" ? "Drop 002" : category;
}

/** Contract/display category string → Prisma enum member. */
export function categoryToEnum(display: string): ArticleCategory {
  return (display === "Drop 002" ? "Drop002" : display) as ArticleCategory;
}

/** ISO DateTime → the prototype's "02 Jun 2026" display string (en-GB). */
export function formatArticleDate(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

/**
 * Shape a DB Article row into the `SM_API.getArticles` contract (BACKEND.md §1).
 * `body` is included on the row but callers may omit it for the list feed.
 */
export function serializeArticle(a: Article) {
  return {
    id: a.id,
    kicker: a.kicker,
    category: categoryToDisplay(a.category),
    title: a.title,
    excerpt: a.excerpt,
    body: a.body ?? undefined,
    date: formatArticleDate(a.date),
    read: a.read,
    author: a.author,
    image: a.image,
    feature: a.feature,
  };
}
