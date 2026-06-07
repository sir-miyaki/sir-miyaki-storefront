// Sir Miyaki — Journal feed article card (horizontal: thumb | text).
// Verbatim port of ArticleCard from designs/components/journal.jsx. The
// prototype's onClick(onOpen) becomes a real Next <Link> to /journal/:id.
// Mobile (README §Journal): horizontal cards stack image-over-text.
"use client";

import { useState } from "react";
import Link from "next/link";
import { Kicker } from "@/components/ui";
import type { SMArticle } from "@/lib/sm-api";

export function ArticleCard({ article }: { article: SMArticle }) {
  const [hover, setHover] = useState(false);
  return (
    <Link
      href={`/journal/${article.id}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className="sm-article-card"
      style={{ textDecoration: "none", cursor: "pointer" }}
    >
      <div
        className="sm-article-card-media"
        style={{
          aspectRatio: "4/5",
          overflow: "hidden",
          borderRadius: "var(--radius-md)",
          background: "var(--bg-raised)",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={article.image}
          alt=""
          className="sm-article-card-img"
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: hover ? "scale(1.05)" : "scale(1)",
          }}
        />
      </div>
      <div style={{ paddingTop: 4 }}>
        <Kicker style={{ display: "block", marginBottom: 10 }}>
          {article.category} · {article.read}
        </Kicker>
        <h3
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 24,
            color: "var(--fg-heading)",
            margin: "0 0 10px",
            lineHeight: 1.1,
            textDecoration: hover ? "underline" : "none",
            textUnderlineOffset: 4,
          }}
        >
          {article.title}
        </h3>
        <p
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: 13,
            color: "var(--fg-body)",
            lineHeight: 1.6,
            margin: "0 0 14px",
          }}
        >
          {article.excerpt}
        </p>
        <Kicker style={{ fontSize: 10 }}>
          {article.author} · {article.date}
        </Kicker>
      </div>
    </Link>
  );
}

export default ArticleCard;
