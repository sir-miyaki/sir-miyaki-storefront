// Sir Miyaki — Journal (editorial). Feed + article reader. Theme-agnostic.

const SM_ARTICLES = [
  {
    id: "j1", kicker: "Field notes", category: "Process",
    title: "Dyeing in the dark: how Shadow Cell got its colour",
    excerpt: "Three weeks, four failed baths, and a pigment we almost didn't use. The making of the deepest black we've ever shipped.",
    date: "02 Jun 2026", read: "6 min",
    author: "Tshepo Seleke",
    image: "https://images.unsplash.com/photo-1605518216938-7c31b7b14ad0?w=1100&q=80",
    feature: true,
  },
  {
    id: "j2", kicker: "Conversation", category: "People",
    title: "On restraint — a studio talk",
    excerpt: "Why making fewer things, slowly, is the hardest discipline in fashion.",
    date: "28 May 2026", read: "4 min", author: "Studio",
    image: "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=700&q=80",
  },
  {
    id: "j3", kicker: "Lookbook", category: "Drop 002",
    title: "Shadow Cell, shot at 5am",
    excerpt: "The full editorial from the Maboneng rooftop, before the city woke up.",
    date: "24 May 2026", read: "2 min", author: "Studio",
    image: "https://images.unsplash.com/photo-1483985988355-763728e1935b?w=700&q=80",
  },
  {
    id: "j4", kicker: "Field notes", category: "Process",
    title: "The 480gsm question",
    excerpt: "Heavyweight loopback cotton, and why we won't go lighter.",
    date: "19 May 2026", read: "5 min", author: "Tshepo Seleke",
    image: "https://images.unsplash.com/photo-1556905055-8f358a7a47b2?w=700&q=80",
  },
  {
    id: "j5", kicker: "Essay", category: "Culture",
    title: "Streetwear after the hype",
    excerpt: "What's left when the resale market cools and only the clothes remain.",
    date: "12 May 2026", read: "8 min", author: "Guest — N. Dlamini",
    image: "https://images.unsplash.com/photo-1523398002811-999ca8dec234?w=700&q=80",
  },
];

/* ── Journal feed ─────────────────────────────────────────────────────── */
const JournalPage = ({ onOpen }) => {
  const [active, setActive] = React.useState("All");
  const feature = SM_ARTICLES[0];
  const showFeature = active === "All";
  const gridItems = active === "All"
    ? SM_ARTICLES.slice(1)
    : SM_ARTICLES.filter((a) => a.category === active);
  return (
    <main>
      {/* Masthead */}
      <section style={{ padding: "48px 28px 28px", borderBottom: "1px solid var(--border-default)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 20 }}>
          <div>
            <Kicker style={{ display: "block", marginBottom: 14 }}>The Journal — Vol. 01</Kicker>
            <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(40px, 6vw, 72px)", color: "var(--fg-heading)", margin: 0, lineHeight: 0.95 }}>
              Notes from<br/>the studio
            </h1>
          </div>
          <p style={{ fontFamily: "var(--font-sans)", fontSize: 14, color: "var(--fg-body)", maxWidth: 320, lineHeight: 1.6, margin: 0 }}>
            Process, people and the thinking behind each release. Published when there's something worth saying — not before.
          </p>
        </div>
        <div style={{ marginTop: 28 }}>
          <FilterChips options={withCounts(SM_JOURNAL_CATEGORIES, SM_ARTICLES, (a) => a.category)} value={active} onChange={setActive} />
        </div>
      </section>

      {/* Featured lead */}
      {showFeature && (
      <section style={{ padding: "32px 28px" }}>
        <a href="#" onClick={(e) => { e.preventDefault(); onOpen(feature); }}
          style={{ display: "grid", gridTemplateColumns: "minmax(0,1.3fr) minmax(0,1fr)", gap: 36, alignItems: "center", textDecoration: "none", cursor: "pointer" }}>
          <div style={{ aspectRatio: "16/10", overflow: "hidden", borderRadius: "var(--radius-md)", background: "var(--bg-raised)" }}>
            <img src={feature.image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
              <Tag tone="voltage">Featured</Tag>
              <Kicker>{feature.kicker} · {feature.read}</Kicker>
            </div>
            <h2 style={{ fontFamily: "var(--font-display)", fontSize: 40, color: "var(--fg-heading)", margin: "0 0 16px", lineHeight: 1.02 }}>{feature.title}</h2>
            <p style={{ fontFamily: "var(--font-sans)", fontSize: 15, color: "var(--fg-body)", lineHeight: 1.65, margin: "0 0 22px", maxWidth: 460 }}>{feature.excerpt}</p>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <Kicker style={{ fontSize: 10 }}>{feature.author} · {feature.date}</Kicker>
              <SMIcon name="arrow_forward" size={16} color="var(--fg-heading)" />
            </div>
          </div>
        </a>
      </section>
      )}

      {/* Grid */}
      <section style={{ padding: showFeature ? "16px 28px 72px" : "32px 28px 72px" }}>
        {gridItems.length > 0 ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 28 }}>
            {gridItems.map((a) => <ArticleCard key={a.id} article={a} onOpen={onOpen} />)}
          </div>
        ) : (
          <div style={{ padding: "48px 0", textAlign: "center" }}>
            <Kicker>No stories in “{active}” yet</Kicker>
          </div>
        )}
      </section>
    </main>
  );
};

const ArticleCard = ({ article, onOpen }) => {
  const [hover, setHover] = React.useState(false);
  return (
    <a href="#" onClick={(e) => { e.preventDefault(); onOpen(article); }}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      style={{ display: "grid", gridTemplateColumns: "200px 1fr", gap: 20, textDecoration: "none", cursor: "pointer", alignItems: "start" }}>
      <div style={{ aspectRatio: "4/5", overflow: "hidden", borderRadius: "var(--radius-md)", background: "var(--bg-raised)" }}>
        <img src={article.image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", transition: "transform 600ms cubic-bezier(0.4,0,0.2,1)", transform: hover ? "scale(1.05)" : "scale(1)" }} />
      </div>
      <div style={{ paddingTop: 4 }}>
        <Kicker style={{ display: "block", marginBottom: 10 }}>{article.category} · {article.read}</Kicker>
        <h3 style={{ fontFamily: "var(--font-display)", fontSize: 24, color: "var(--fg-heading)", margin: "0 0 10px", lineHeight: 1.1, textDecoration: hover ? "underline" : "none", textUnderlineOffset: 4 }}>{article.title}</h3>
        <p style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--fg-body)", lineHeight: 1.6, margin: "0 0 14px" }}>{article.excerpt}</p>
        <Kicker style={{ fontSize: 10 }}>{article.author} · {article.date}</Kicker>
      </div>
    </a>
  );
};

/* ── Article reader ───────────────────────────────────────────────────── */
const ArticleDetail = ({ article, onBack, onOpen }) => {
  const more = SM_ARTICLES.filter((a) => a.id !== article.id).slice(0, 3);
  return (
    <main>
      <article>
        {/* Hero */}
        <header style={{ padding: "24px 28px 0" }}>
          <button onClick={onBack} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "transparent", border: 0, color: "var(--fg-muted)", cursor: "pointer", fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 28 }}>
            <SMIcon name="arrow_back" size={14} /> The Journal
          </button>
          <div style={{ maxWidth: 760, margin: "0 auto", textAlign: "center" }}>
            <Kicker style={{ display: "block", marginBottom: 18 }}>{article.category} · {article.kicker}</Kicker>
            <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(36px, 5vw, 60px)", color: "var(--fg-heading)", margin: "0 0 22px", lineHeight: 1.02 }}>{article.title}</h1>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 12 }}>
              <Kicker style={{ fontSize: 10 }}>{article.author}</Kicker>
              <span style={{ width: 3, height: 3, borderRadius: "50%", background: "var(--fg-muted)" }} />
              <Kicker style={{ fontSize: 10 }}>{article.date}</Kicker>
              <span style={{ width: 3, height: 3, borderRadius: "50%", background: "var(--fg-muted)" }} />
              <Kicker style={{ fontSize: 10 }}>{article.read} read</Kicker>
            </div>
          </div>
        </header>

        <div style={{ padding: "36px 28px", maxWidth: 1100, margin: "0 auto" }}>
          <div style={{ aspectRatio: "16/9", overflow: "hidden", borderRadius: "var(--radius-md)", background: "var(--bg-raised)" }}>
            <img src={article.image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </div>
        </div>

        {/* Body */}
        <div style={{ maxWidth: 680, margin: "0 auto", padding: "0 28px 64px" }}>
          <p style={{ fontFamily: "var(--font-display)", fontSize: 24, color: "var(--fg-heading)", lineHeight: 1.4, margin: "0 0 28px" }}>
            {article.excerpt}
          </p>
          {[
            "We started with a refusal. The first three dye baths came back the colour of wet slate — close, but legible. You could still read the weave, still see where the light caught the cotton. That wasn't the point.",
            "Shadow Cell was supposed to disappear. Not in a literal sense, but in the way a well-cut garment recedes until all you notice is the person inside it. To get there we had to overdye, rest, and overdye again — a process that wastes time and pigment in roughly equal measure.",
            "By the fourth bath the fabric had stopped reflecting and started absorbing. Held at arm's length under studio light it read as a single uninterrupted field. Held closer, the loopback texture surfaced like grain in a photograph. That contrast — flat at distance, alive up close — is the whole brief.",
          ].map((para, i) => (
            <p key={i} style={{ fontFamily: "var(--font-sans)", fontSize: 16, color: "var(--fg-body)", lineHeight: 1.8, margin: "0 0 24px" }}>{para}</p>
          ))}
          <blockquote style={{ borderLeft: "2px solid var(--primary)", paddingLeft: 22, margin: "36px 0", fontFamily: "var(--font-display)", fontSize: 28, color: "var(--fg-heading)", lineHeight: 1.35 }}>
            "If you can still read the cloth, you haven't gone far enough."
          </blockquote>
          <p style={{ fontFamily: "var(--font-sans)", fontSize: 16, color: "var(--fg-body)", lineHeight: 1.8, margin: "0 0 24px" }}>
            The final run is numbered to 120. Each piece carries the bath number it came from stitched into the inner placket — a small record of the failures it took to get there.
          </p>
        </div>
      </article>

      {/* More */}
      <section style={{ padding: "48px 28px 72px", borderTop: "1px solid var(--border-default)" }}>
        <Kicker style={{ display: "block", marginBottom: 24 }}>Keep reading</Kicker>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 24 }}>
          {more.map((a) => (
            <a key={a.id} href="#" onClick={(e) => { e.preventDefault(); onOpen(a); window.scrollTo({ top: 0 }); }} style={{ textDecoration: "none", cursor: "pointer" }}>
              <div style={{ aspectRatio: "3/2", overflow: "hidden", borderRadius: "var(--radius-md)", background: "var(--bg-raised)", marginBottom: 14 }}>
                <img src={a.image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              </div>
              <Kicker style={{ fontSize: 10, display: "block", marginBottom: 8 }}>{a.category}</Kicker>
              <h3 style={{ fontFamily: "var(--font-display)", fontSize: 20, color: "var(--fg-heading)", margin: 0, lineHeight: 1.1 }}>{a.title}</h3>
            </a>
          ))}
        </div>
      </section>
    </main>
  );
};

Object.assign(window, { SM_ARTICLES, JournalPage, ArticleDetail });
