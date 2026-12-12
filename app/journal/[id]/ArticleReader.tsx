// Sir Miyaki — Journal article reader, route /journal/:id (spec 0019).
// Verbatim port of ArticleDetail from designs/components/journal.jsx: back link,
// centred hero (kicker · title · byline of author / date / read), full-bleed
// image, body prose with a pull-quote, and a "Keep reading" rail of 3 related
// articles. The prototype's onBack/onOpen handlers become real Next <Link>s.
//
// NOTE: the prototype renders a fixed body (the Shadow Cell field-notes prose)
// for every article — it has no per-article body field. Ported verbatim so copy
// matches the source of truth; a future spec can attach real bodies to SMArticle.
//
// Responsive (README §Journal): single centred column; page padding 28px → 16px
// on phone; related rail 1-up → 3-up at 720px.
import Link from "next/link";
import { Kicker, SMIcon } from "@/components/ui";
import type { SMArticle } from "@/lib/sm-api";

const BODY_PARAS = [
  "We started with a refusal. The first three dye baths came back the colour of wet slate — close, but legible. You could still read the weave, still see where the light caught the cotton. That wasn't the point.",
  "Shadow Cell was supposed to disappear. Not in a literal sense, but in the way a well-cut garment recedes until all you notice is the person inside it. To get there we had to overdye, rest, and overdye again — a process that wastes time and pigment in roughly equal measure.",
  "By the fourth bath the fabric had stopped reflecting and started absorbing. Held at arm's length under studio light it read as a single uninterrupted field. Held closer, the loopback texture surfaced like grain in a photograph. That contrast — flat at distance, alive up close — is the whole brief.",
];

export function ArticleReader({
  article,
  related,
}: {
  article: SMArticle;
  related: SMArticle[];
}) {
  return (
    <main>
      <article>
        {/* Hero */}
        <header className="sm-reader-head">
          <Link
            href="/journal"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              background: "transparent",
              border: 0,
              color: "var(--fg-muted)",
              cursor: "pointer",
              fontFamily: "var(--font-mono)",
              fontSize: 11,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              marginBottom: 28,
              textDecoration: "none",
            }}
          >
            <SMIcon name="arrow_back" size={14} /> The Journal
          </Link>
          <div style={{ maxWidth: 760, margin: "0 auto", textAlign: "center" }}>
            <Kicker style={{ display: "block", marginBottom: 18 }}>
              {article.category} · {article.kicker}
            </Kicker>
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(36px, 5vw, 60px)",
                color: "var(--fg-heading)",
                margin: "0 0 22px",
                lineHeight: 1.02,
              }}
            >
              {article.title}
            </h1>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 12 }}>
              <Kicker style={{ fontSize: 10 }}>{article.author}</Kicker>
              <span
                style={{
                  width: 3,
                  height: 3,
                  borderRadius: "50%",
                  background: "var(--fg-muted)",
                }}
              />
              <Kicker style={{ fontSize: 10 }}>{article.date}</Kicker>
              <span
                style={{
                  width: 3,
                  height: 3,
                  borderRadius: "50%",
                  background: "var(--fg-muted)",
                }}
              />
              <Kicker style={{ fontSize: 10 }}>{article.read} read</Kicker>
            </div>
          </div>
        </header>

        <div className="sm-reader-hero">
          <div
            style={{
              aspectRatio: "16/9",
              overflow: "hidden",
              borderRadius: "var(--radius-md)",
              background: "var(--bg-raised)",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={article.image}
              alt=""
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          </div>
        </div>

        {/* Body */}
        <div className="sm-reader-body">
          <p
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 24,
              color: "var(--fg-heading)",
              lineHeight: 1.4,
              margin: "0 0 28px",
            }}
          >
            {article.excerpt}
          </p>
          {BODY_PARAS.map((para, i) => (
            <p
              key={i}
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: 16,
                color: "var(--fg-body)",
                lineHeight: 1.8,
                margin: "0 0 24px",
              }}
            >
              {para}
            </p>
          ))}
          <blockquote
            style={{
              borderLeft: "2px solid var(--primary)",
              paddingLeft: 22,
              margin: "36px 0",
              fontFamily: "var(--font-display)",
              fontSize: 28,
              color: "var(--fg-heading)",
              lineHeight: 1.35,
            }}
          >
            &quot;If you can still read the cloth, you haven&apos;t gone far
            enough.&quot;
          </blockquote>
          <p
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 16,
              color: "var(--fg-body)",
              lineHeight: 1.8,
              margin: "0 0 24px",
            }}
          >
            The final run is numbered to 120. Each piece carries the bath number
            it came from stitched into the inner placket — a small record of the
            failures it took to get there.
          </p>
        </div>
      </article>

      {/* More */}
      <section className="sm-reader-more">
        <Kicker style={{ display: "block", marginBottom: 24 }}>Keep reading</Kicker>
        <div className="sm-reader-more-grid">
          {related.map((a) => (
            <Link
              key={a.id}
              href={`/journal/${a.id}`}
              style={{ textDecoration: "none", cursor: "pointer" }}
            >
              <div
                style={{
                  aspectRatio: "3/2",
                  overflow: "hidden",
                  borderRadius: "var(--radius-md)",
                  background: "var(--bg-raised)",
                  marginBottom: 14,
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={a.image}
                  alt=""
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              </div>
              <Kicker style={{ fontSize: 10, display: "block", marginBottom: 8 }}>
                {a.category}
              </Kicker>
              <h3
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 20,
                  color: "var(--fg-heading)",
                  margin: 0,
                  lineHeight: 1.1,
                }}
              >
                {a.title}
              </h3>
            </Link>
          ))}
        </div>
      </section>

      {/* Mobile-first responsive layer — base ~360px; widen at 720px. */}
      <style>{`
        .sm-reader-head { padding: 24px 16px 0; }
        .sm-reader-hero {
          padding: 36px 16px;
          max-width: 1100px;
          margin: 0 auto;
        }
        .sm-reader-body {
          max-width: 680px;
          margin: 0 auto;
          padding: 0 16px 64px;
        }
        .sm-reader-more {
          padding: 48px 16px 72px;
          border-top: 1px solid var(--border-default);
        }
        .sm-reader-more-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 24px;
        }
        @media (min-width: 460px) {
          .sm-reader-more-grid { grid-template-columns: repeat(2, 1fr); }
        }
        @media (min-width: 720px) {
          .sm-reader-head { padding: 24px 28px 0; }
          .sm-reader-hero { padding: 36px 28px; }
          .sm-reader-body { padding: 0 28px 64px; }
          .sm-reader-more { padding: 48px 28px 72px; }
          .sm-reader-more-grid { grid-template-columns: repeat(3, 1fr); }
        }
      `}</style>
    </main>
  );
}

export default ArticleReader;
