// Sir Miyaki — Drops index. Chaptered release calendar. Theme-agnostic.

const SM_DROPS = [
  {
    id: "d003", n: "003", title: "Concrete Bloom", status: "upcoming",
    window: "Opens 27 Jun 2026 · 18:00 SAST", pieces: "Numbered to 90",
    blurb: "Washed greys and a single bloom of colour. Our first foray into mid-weight nylon.",
    image: "https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1000&q=80",
    target: Date.now() + (21 * 86400000),
  },
  {
    id: "d002", n: "002", title: "Shadow Cell", status: "live",
    window: "Live now · while stock lasts", pieces: "Numbered to 120",
    blurb: "Heavyweight loopback, garment-dyed to a shadow. The deepest black we've shipped.",
    image: "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=1000&q=80",
  },
  {
    id: "d001", n: "001", title: "First Cut", status: "soldout",
    window: "Released 14 Mar 2026 · Archived", pieces: "Sold out · 80 pieces",
    blurb: "Where it started. Boxy tees, a single hoodie, and the embroidery that became our mark.",
    image: "https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?w=1000&q=80",
  },
];

const STATUS_META = {
  live:     { tone: "live",    label: "Live now" },
  upcoming: { tone: "default", label: "Upcoming" },
  soldout:  { tone: "soft",    label: "Sold out" },
};

const DropsPage = ({ onShop, onLookbook }) => (
  <main>
    {/* Masthead */}
    <section style={{ padding: "48px 28px 32px", borderBottom: "1px solid var(--border-default)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 20 }}>
        <div>
          <Kicker style={{ display: "block", marginBottom: 14 }}>Release calendar</Kicker>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(40px, 6vw, 72px)", color: "var(--fg-heading)", margin: 0, lineHeight: 0.95 }}>
            The Drops
          </h1>
        </div>
        <p style={{ fontFamily: "var(--font-sans)", fontSize: 14, color: "var(--fg-body)", maxWidth: 340, lineHeight: 1.6, margin: 0 }}>
          Each chapter is cut once and numbered. When a drop sells through, it's archived — never restocked. Join the list for first access.
        </p>
      </div>
    </section>

    {/* Chapter rows */}
    <section style={{ padding: "12px 28px 72px" }}>
      {SM_DROPS.map((drop, i) => (
        <DropRow key={drop.id} drop={drop} flip={i % 2 === 1} onShop={onShop} onLookbook={onLookbook} />
      ))}
    </section>
  </main>
);

const DropRow = ({ drop, flip, onShop, onLookbook }) => {
  const meta = STATUS_META[drop.status];
  const media = (
    <div style={{ position: "relative", aspectRatio: "4/3", overflow: "hidden", borderRadius: "var(--radius-md)", background: "var(--bg-raised)" }}>
      <img src={drop.image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", filter: drop.status === "soldout" ? "grayscale(0.8) brightness(0.7)" : "none" }} />
      <span style={{ position: "absolute", top: 16, left: 18, fontFamily: "var(--font-mono)", fontSize: 56, fontWeight: 500, color: "var(--fg-on-dark)", mixBlendMode: "difference", lineHeight: 1, letterSpacing: "-0.02em" }}>{drop.n}</span>
    </div>
  );
  const body = (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
        <Tag tone={meta.tone}>{meta.label}</Tag>
        <Kicker>Chapter {drop.n}</Kicker>
      </div>
      <h2 style={{ fontFamily: "var(--font-display)", fontSize: 44, color: "var(--fg-heading)", margin: "0 0 14px", lineHeight: 1 }}>{drop.title}</h2>
      <p style={{ fontFamily: "var(--font-sans)", fontSize: 15, color: "var(--fg-body)", lineHeight: 1.65, margin: "0 0 18px", maxWidth: 440 }}>{drop.blurb}</p>

      <div style={{ display: "flex", gap: 24, marginBottom: 22 }}>
        <div><Kicker style={{ fontSize: 10, display: "block", marginBottom: 4 }}>Window</Kicker><span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--fg-heading)" }}>{drop.window}</span></div>
        <div><Kicker style={{ fontSize: 10, display: "block", marginBottom: 4 }}>Run</Kicker><span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--fg-heading)" }}>{drop.pieces}</span></div>
      </div>

      {drop.status === "upcoming" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, alignItems: "flex-start" }}>
          <DropCountdown target={drop.target} label={"Drop " + drop.n + " — " + drop.title} compact />
          <SMButton variant="voltage" icon="notifications">Notify me</SMButton>
        </div>
      )}
      {drop.status === "live" && <SMButton variant="solid" iconAfter="arrow_forward" onClick={onShop}>Shop the drop</SMButton>}
      {drop.status === "soldout" && <SMButton variant="outline" iconAfter="arrow_forward" onClick={onLookbook}>View the lookbook</SMButton>}
    </div>
  );
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 44, alignItems: "stretch", padding: "44px 0", borderBottom: "1px solid var(--border-default)" }}>
      {flip ? <>{body}{media}</> : <>{media}{body}</>}
    </div>
  );
};

Object.assign(window, { SM_DROPS, DropsPage, DropRow });
