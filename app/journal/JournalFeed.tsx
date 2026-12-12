// Sir Miyaki — Journal feed surface, route /journal (spec 0019).
// Verbatim port of JournalPage from designs/components/journal.jsx: masthead
// ("The Journal — Vol. 01" / "Notes from the studio") + category FilterChips +
// a featured split (1.3fr | 1fr, shown only on "All") + a 2-up grid of
// ArticleCards. Binds to SM_API.getArticles() (the seam — mock now, real fetch
// in 0023); category narrowing stays client-side over the fetched feed.
//
// Responsive (README §Journal): feature split stacks on mobile; grid → 1-up;
// page padding 28px → 16px on phone. Breakpoints 460/720.
"use client";

import { useState } from "react";
import Link from "next/link";
import { Kicker, Tag, SMIcon, FilterChips } from "@/components/ui";
import { SM_JOURNAL_CATEGORIES, type SMArticle } from "@/lib/sm-api";
import { ArticleCard } from "./ArticleCard";

// Decorate the journal categories with result counts (mirrors the prototype's
// withCounts(SM_JOURNAL_CATEGORIES, SM_ARTICLES, (a) => a.category)). withCounts
// is generic; articles satisfy { value/label } via the keyFn, so cast the list.
function categoryChips(articles: SMArticle[]) {
  return SM_JOURNAL_CATEGORIES.map((c) =>
    c.value === "All"
      ? { ...c, count: articles.length }
      : { ...c, count: articles.filter((a) => a.category === c.value).length },
  );
}

export function JournalFeed({ articles }: { articles: SMArticle[] }) {
  const [active, setActive] = useState("All");
  const feature = articles[0];
  const showFeature = active === "All";
  const gridItems =
    active === "All"
      ? articles.slice(1)
      : articles.filter((a) => a.category === active);

  return (
    <main>
      {/* Masthead */}
      <section className="sm-journal-masthead">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            flexWrap: "wrap",
            gap: 20,
          }}
        >
          <div>
            <Kicker style={{ display: "block", marginBottom: 14 }}>
              The Journal — Vol. 01
            </Kicker>
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(40px, 6vw, 72px)",
                color: "var(--fg-heading)",
                margin: 0,
                lineHeight: 0.95,
              }}
            >
              Notes from
              <br />
              the studio
            </h1>
          </div>
          <p
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 14,
              color: "var(--fg-body)",
              maxWidth: 320,
              lineHeight: 1.6,
              margin: 0,
            }}
          >
            Process, people and the thinking behind each release. Published when
            there&apos;s something worth saying — not before.
          </p>
        </div>
        <div style={{ marginTop: 28 }}>
          <FilterChips
            options={categoryChips(articles)}
            value={active}
            onChange={setActive}
          />
        </div>
      </section>

      {/* Featured lead */}
      {showFeature && feature && (
        <section className="sm-journal-feature-section">
          <Link
            href={`/journal/${feature.id}`}
            className="sm-journal-feature"
            style={{ textDecoration: "none", cursor: "pointer" }}
          >
            <div
              style={{
                aspectRatio: "16/10",
                overflow: "hidden",
                borderRadius: "var(--radius-md)",
                background: "var(--bg-raised)",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={feature.image}
                alt=""
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            </div>
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  marginBottom: 18,
                }}
              >
                <Tag tone="voltage">Featured</Tag>
                <Kicker>
                  {feature.kicker} · {feature.read}
                </Kicker>
              </div>
              <h2
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 40,
                  color: "var(--fg-heading)",
                  margin: "0 0 16px",
                  lineHeight: 1.02,
                }}
              >
                {feature.title}
              </h2>
              <p
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: 15,
                  color: "var(--fg-body)",
                  lineHeight: 1.65,
                  margin: "0 0 22px",
                  maxWidth: 460,
                }}
              >
                {feature.excerpt}
              </p>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <Kicker style={{ fontSize: 10 }}>
                  {feature.author} · {feature.date}
                </Kicker>
                <SMIcon name="arrow_forward" size={16} color="var(--fg-heading)" />
              </div>
            </div>
          </Link>
        </section>
      )}

      {/* Grid */}
      <section
        className={
          showFeature ? "sm-journal-grid-section with-feature" : "sm-journal-grid-section"
        }
      >
        {gridItems.length > 0 ? (
          <div className="sm-journal-grid">
            {gridItems.map((a) => (
              <ArticleCard key={a.id} article={a} />
            ))}
          </div>
        ) : (
          <div style={{ padding: "48px 0", textAlign: "center" }}>
            <Kicker>No stories in “{active}” yet</Kicker>
          </div>
        )}
      </section>

      {/* Mobile-first responsive layer — base ~360px stacks; split at 720px. */}
      <style>{`
        .sm-journal-masthead {
          padding: 48px 16px 28px;
          border-bottom: 1px solid var(--border-default);
        }
        .sm-journal-feature-section { padding: 32px 16px; }
        .sm-journal-grid-section { padding: 32px 16px 72px; }
        .sm-journal-grid-section.with-feature { padding: 16px 16px 72px; }

        /* Featured split: stacks on phone, 1.3fr | 1fr on desktop. */
        .sm-journal-feature {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 24px;
          align-items: center;
        }

        /* Article cards: image-over-text on phone, thumb | text from 460px. */
        .sm-article-card {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 16px;
          align-items: start;
        }
        .sm-article-card-img {
          transition: transform 600ms cubic-bezier(0.4, 0, 0.2, 1);
        }

        /* Grid of cards: 1-up on phone, 2-up from 720px. */
        .sm-journal-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 28px;
        }

        @media (min-width: 460px) {
          .sm-article-card {
            grid-template-columns: 160px minmax(0, 1fr);
            gap: 20px;
          }
        }

        @media (min-width: 720px) {
          .sm-journal-masthead { padding: 48px 28px 28px; }
          .sm-journal-feature-section { padding: 32px 28px; }
          .sm-journal-grid-section { padding: 32px 28px 72px; }
          .sm-journal-grid-section.with-feature { padding: 16px 28px 72px; }
          .sm-journal-feature {
            grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
            gap: 36px;
          }
          .sm-article-card { grid-template-columns: 200px minmax(0, 1fr); }
          .sm-journal-grid { grid-template-columns: repeat(2, 1fr); }
        }

        @media (prefers-reduced-motion: reduce) {
          .sm-article-card-img { transition: none; }
        }
      `}</style>
    </main>
  );
}

export default JournalFeed;
