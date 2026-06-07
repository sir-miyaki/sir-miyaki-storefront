// Sir Miyaki — storefront page compositions. Composes commerce.jsx atoms.

/* ── Product catalogue (mock) ─────────────────────────────────────────── */
const SM_PRODUCTS = [
  { id: "p1", name: "Shadow Cell Hoodie", collection: "Drop 002 · Shadow Cell", price: 1850, image: "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?w=700&q=80", tag: "New", lowStock: 4 },
  { id: "p2", name: "Ronin Cargo Pant", collection: "Core", price: 1490, image: "https://images.unsplash.com/photo-1473966968600-fa801b869a1a?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?w=700&q=80" },
  { id: "p3", name: "Meridian Tee — Bone", collection: "Core", price: 690, compareAt: 890, image: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?w=700&q=80", tag: "Sale", tagTone: "voltage" },
  { id: "p4", name: "Cell Division Jacket", collection: "Drop 002 · Shadow Cell", price: 2950, image: "https://images.unsplash.com/photo-1551028719-00167b16eac5?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1544022613-e87ca75a784a?w=700&q=80", soldOut: true },
  { id: "p5", name: "Static Crew Knit", collection: "Core", price: 1290, image: "https://images.unsplash.com/photo-1576566588028-4147f3842f27?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1620012253295-c15cc3e65df4?w=700&q=80" },
  { id: "p6", name: "Grid Beanie", collection: "Accessories", price: 390, image: "https://images.unsplash.com/photo-1576871337622-98d48d1cf531?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1517941823-815bea90d291?w=700&q=80", lowStock: 2 },
];

const SM_SIZES = [
  { label: "XS", stock: 5 }, { label: "S", stock: 2 }, { label: "M", stock: 8 },
  { label: "L", stock: 0 }, { label: "XL", stock: 3 },
];

/* ── Announcement bar ─────────────────────────────────────────────────── */
const AnnouncementBar = () => (
  <div style={{ background: "var(--primary)", color: "var(--fg-on-primary)", textAlign: "center", padding: "7px 16px" }}>
    <Kicker color="var(--fg-on-primary)" style={{ fontSize: 10 }}>Drop 002 — Shadow Cell · Friday 18:00 SAST · Free shipping over R1500</Kicker>
  </div>
);

/* ── Header ───────────────────────────────────────────────────────────── */
const Header = ({ cartCount, onCart, onNav, active, onSearch, onAccount, wishCount = 0 }) => {
  const links = ["Shop", "Drops", "Lookbook", "Journal"];
  return (
    <header style={{ position: "sticky", top: 0, zIndex: 40, background: "color-mix(in srgb, var(--bg-page) 82%, transparent)", backdropFilter: "blur(12px)", borderBottom: "1px solid var(--border-default)" }}>
      <div className="sm-header-inner" style={{ display: "flex", alignItems: "center", height: 64, padding: "0 28px", gap: 28 }}>
        <nav className="sm-header-nav" style={{ display: "flex", gap: 22, flex: 1 }}>
          {links.map((l) => (
            <a key={l} href="#" onClick={(e) => { e.preventDefault(); onNav?.(l.toLowerCase()); }}
              style={{ fontFamily: "var(--font-sans)", fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em", color: active === l.toLowerCase() ? "var(--fg-heading)" : "var(--fg-muted)", textDecoration: "none", transition: "color 150ms" }}>{l}</a>
          ))}
        </nav>
        <a href="#" onClick={(e) => { e.preventDefault(); onNav?.("home"); }} style={{ fontFamily: "var(--font-display)", fontSize: 26, color: "var(--fg-heading)", textDecoration: "none", letterSpacing: "0.02em", lineHeight: 1 }}>
          Sir&nbsp;Miyaki
        </a>
        <div style={{ display: "flex", gap: 8, flex: 1, justifyContent: "flex-end", alignItems: "center" }}>
          <button onClick={onSearch} style={iconBtnSM}><SMIcon name="search" size={20} /></button>
          <button onClick={() => onNav("wishlist")} style={{ ...iconBtnSM, position: "relative" }}>
            <SMIcon name="favorite" size={20} />
            {wishCount > 0 && (
              <span style={{ position: "absolute", top: 2, right: 2, minWidth: 16, height: 16, padding: "0 4px", borderRadius: 8, background: "var(--primary)", color: "var(--fg-on-primary)", fontFamily: "var(--font-mono)", fontSize: 9, fontWeight: 500, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{wishCount}</span>
            )}
          </button>
          <button onClick={onAccount} style={iconBtnSM}><SMIcon name="person" size={20} /></button>
          <button onClick={onCart} style={{ ...iconBtnSM, position: "relative" }}>
            <SMIcon name="shopping_bag" size={20} />
            {cartCount > 0 && (
              <span style={{ position: "absolute", top: 2, right: 2, minWidth: 16, height: 16, padding: "0 4px", borderRadius: 8, background: "var(--primary)", color: "var(--fg-on-primary)", fontFamily: "var(--font-mono)", fontSize: 9, fontWeight: 500, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{cartCount}</span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
const iconBtnSM = { width: 40, height: 40, background: "transparent", border: 0, color: "var(--fg-heading)", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: "var(--radius-sm)" };

/* ── Hero ─────────────────────────────────────────────────────────────── */
const Hero = ({ dropTarget, onShop, grain = 0.18 }) => (
  <section style={{ position: "relative", minHeight: 600, display: "flex", alignItems: "flex-end", overflow: "hidden", background: "var(--ink-950)" }}>
    <img src="https://images.unsplash.com/photo-1604644401890-0bd678c83788?w=1400&q=80" alt=""
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.42 }} />
    <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, var(--ink-950) 6%, transparent 60%), linear-gradient(to right, var(--ink-950) 0%, transparent 50%)" }} />
    {/* grain */}
    <div style={{ position: "absolute", inset: 0, opacity: grain, pointerEvents: "none", backgroundImage: "url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22120%22 height=%22120%22><filter id=%22n%22><feTurbulence type=%22fractalNoise%22 baseFrequency=%220.9%22 numOctaves=%222%22/><feColorMatrix type=%22saturate%22 values=%220%22/></filter><rect width=%22100%25%22 height=%22100%25%22 filter=%22url(%23n)%22 opacity=%220.5%22/></svg>')" }} />
    <div style={{ position: "relative", padding: "0 28px 56px", width: "100%", display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 32, flexWrap: "wrap" }}>
      <div style={{ maxWidth: 620 }}>
        <Kicker style={{ marginBottom: 18, display: "block" }}>Chapter 02 — The Shadow Cell</Kicker>
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(48px, 8vw, 96px)", color: "var(--fg-heading)", lineHeight: 0.92, margin: 0, letterSpacing: "-0.01em" }}>
          Precision<br/>worn as <span style={{ fontStyle: "italic", color: "var(--primary)" }}>armour</span>.
        </h1>
        <p style={{ fontFamily: "var(--font-sans)", fontSize: 15, color: "var(--fg-body)", margin: "22px 0 28px", maxWidth: 440, lineHeight: 1.6 }}>
          A limited cut of 120 pieces. Cut, dyed and finished in Johannesburg. Once it's gone, it stays gone.
        </p>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <SMButton variant="solid" size="lg" iconAfter="arrow_forward" onClick={onShop}>Shop the drop</SMButton>
          <SMButton variant="outline" size="lg">Watch the film</SMButton>
        </div>
      </div>
      <div style={{ background: "color-mix(in srgb, var(--bg-surface) 70%, transparent)", border: "1px solid var(--border-default)", borderRadius: "var(--radius-md)", padding: "20px 24px", backdropFilter: "blur(8px)" }}>
        <DropCountdown target={dropTarget} compact />
      </div>
    </div>
  </section>
);

/* ── Product grid ─────────────────────────────────────────────────────── */
const ProductGrid = ({ onOpen, columns = 3 }) => {
  const [cat, setCat] = React.useState("all");
  const options = withCounts(SM_PRODUCT_CATEGORIES, SM_PRODUCTS);
  const list = filterProducts(SM_PRODUCTS, cat);
  return (
  <section style={{ padding: "64px 28px" }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 32, gap: 16, flexWrap: "wrap" }}>
      <div>
        <Kicker style={{ display: "block", marginBottom: 10 }}>Index — {SM_PRODUCTS.length} pieces</Kicker>
        <h2 style={{ fontFamily: "var(--font-display)", fontSize: 38, color: "var(--fg-heading)", margin: 0 }}>The collection</h2>
      </div>
      <FilterChips options={options} value={cat} onChange={setCat} />
    </div>
    {list.length > 0 ? (
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: 24 }}>
        {list.map((p) => <ProductCard key={p.id} product={p} onOpen={onOpen} />)}
      </div>
    ) : (
      <div style={{ padding: "48px 0", textAlign: "center" }}><Kicker>No pieces in this category</Kicker></div>
    )}
  </section>
  );
};

/* ── Manifesto strip ──────────────────────────────────────────────────── */
const Manifesto = () => (
  <section style={{ padding: "80px 28px", borderTop: "1px solid var(--border-default)", borderBottom: "1px solid var(--border-default)" }}>
    <div style={{ maxWidth: 820, margin: "0 auto", textAlign: "center" }}>
      <Kicker style={{ display: "block", marginBottom: 24 }}>Manifesto — №001</Kicker>
      <p style={{ fontFamily: "var(--font-display)", fontSize: "clamp(26px, 4vw, 40px)", color: "var(--fg-heading)", lineHeight: 1.25, margin: 0 }}>
        We make few things, slowly. Each piece is a discipline — cut to a line, dyed to a shadow, numbered and released once. The rest is silence.
      </p>
    </div>
  </section>
);

/* ── Newsletter ───────────────────────────────────────────────────────── */
const Newsletter = () => {
  const [email, setEmail] = React.useState("");
  const [done, setDone] = React.useState(false);
  return (
    <section style={{ padding: "72px 28px", textAlign: "center" }}>
      <Kicker style={{ display: "block", marginBottom: 16 }}>The list</Kicker>
      <h2 style={{ fontFamily: "var(--font-display)", fontSize: 36, color: "var(--fg-heading)", margin: "0 0 12px" }}>Early access to every drop</h2>
      <p style={{ color: "var(--fg-body)", maxWidth: 420, margin: "0 auto 28px" }}>No noise. A message when something releases, and nothing else.</p>
      {done ? (
        <Kicker color="var(--primary)">You're on the list — check your inbox.</Kicker>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); if (email.includes("@")) setDone(true); }} style={{ display: "flex", gap: 8, maxWidth: 440, margin: "0 auto" }}>
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com"
            style={{ flex: 1, height: 48, padding: "0 16px", background: "var(--bg-surface)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", color: "var(--fg-heading)", fontFamily: "var(--font-mono)", fontSize: 13, outline: "none" }} />
          <SMButton variant="voltage" size="lg">Join</SMButton>
        </form>
      )}
    </section>
  );
};

/* ── Footer ───────────────────────────────────────────────────────────── */
const Footer = ({ onNav }) => {
  const go = (dest) => (e) => { e.preventDefault(); onNav?.(dest); };
  const cols = [
    { h: "Shop", items: [["New drop", "drops"], ["Shop all", "shop"], ["Lookbook", "lookbook"], ["Wishlist", "wishlist"]] },
    { h: "Help", items: [["Shipping & returns", "shipping"], ["Size guide", "size-guide"], ["Contact", "contact"], ["FAQ", "faq"]] },
    { h: "Brand", items: [["About", "about"], ["Journal", "journal"], ["Stockists", "stockists"], ["Account", "account"]] },
  ];
  return (
  <footer style={{ padding: "48px 28px 32px", borderTop: "1px solid var(--border-default)" }}>
    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 32, marginBottom: 40 }}>
      <div style={{ fontFamily: "var(--font-display)", fontSize: 28, color: "var(--fg-heading)" }}>Sir Miyaki</div>
      {cols.map((col) => (
        <div key={col.h} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <Kicker style={{ marginBottom: 4 }}>{col.h}</Kicker>
          {col.items.map(([label, dest]) => <a key={label} href="#" onClick={go(dest)} style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--fg-body)", textDecoration: "none" }}>{label}</a>)}
        </div>
      ))}
    </div>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, paddingTop: 24, borderTop: "1px solid var(--border-default)" }}>
      <Kicker style={{ fontSize: 10 }}>© 2026 Sir Miyaki · Johannesburg</Kicker>
      <div style={{ display: "flex", gap: 16 }}>
        <a href="#" onClick={go("privacy")} style={{ textDecoration: "none" }}><Kicker style={{ fontSize: 10 }}>POPIA</Kicker></a>
        <a href="#" onClick={go("terms")} style={{ textDecoration: "none" }}><Kicker style={{ fontSize: 10 }}>Terms</Kicker></a>
        <a href="#" onClick={go("privacy")} style={{ textDecoration: "none" }}><Kicker style={{ fontSize: 10 }}>Privacy</Kicker></a>
      </div>
    </div>
  </footer>
  );
};

Object.assign(window, { SM_PRODUCTS, SM_SIZES, AnnouncementBar, Header, Hero, ProductGrid, Manifesto, Newsletter, Footer });
