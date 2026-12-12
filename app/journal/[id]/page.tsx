// Sir Miyaki — Journal article reader, route /journal/:id (spec 0019).
// Server component resolves the article by id through the journal seam
// (getArticle — mock today, real GET /api/journal/:id in 0023) plus its 3
// related articles, then hands them to the reader surface. Unknown ids render a
// graceful 404 panel (mirrors the PDP) rather than crashing.
import type { Metadata } from "next";
import Link from "next/link";
import { Kicker, SMButton } from "@/components/ui";
import { getArticle, getRelated } from "../journal-api";
import { ArticleReader } from "./ArticleReader";
import { brandTitle } from "@/lib/brand";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const article = await getArticle(id);
  if (!article) {
    return { title: brandTitle("Story not found") };
  }
  return {
    title: brandTitle(`${article.title} — The Journal`),
    description: article.excerpt,
  };
}

export default async function ArticlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const article = await getArticle(id);

  if (!article) {
    return (
      <main
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 18,
          padding: "80px 16px",
          textAlign: "center",
        }}
      >
        <Kicker>404</Kicker>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 40,
            color: "var(--fg-heading)",
            margin: 0,
          }}
        >
          Story not found
        </h1>
        <p
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: 14,
            color: "var(--fg-muted)",
            margin: 0,
          }}
        >
          This story may have moved or never existed.
        </p>
        <Link href="/journal" style={{ textDecoration: "none" }}>
          <SMButton variant="outline" size="lg" icon="arrow_back">
            The Journal
          </SMButton>
        </Link>
      </main>
    );
  }

  const related = await getRelated(id, 3);
  return <ArticleReader article={article} related={related} />;
}
