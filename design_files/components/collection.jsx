// Sir Miyaki — Collection / PLP. Filterable, sortable catalogue. Reuses ProductCard.

// Extend the base catalogue with a few more pieces + filterable metadata.
const SM_CATALOGUE = [
  ...SM_PRODUCTS.map((p) => ({
    ...p,
    cat: p.collection.includes("Drop") ? "drop002" : p.collection.includes("Access") ? "access" : "core",
  })),
  { id: "p7", name: "Ronin Shell Jacket", collection: "Core", cat: "core", price: 2290, image: "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1544022613-e87ca75a784a?w=700&q=80" },
  { id: "p8", name: "Cell Cap — Bone", collection: "Accessories", cat: "access", price: 450, image: "https://images.unsplash.com/photo-1588850561407-ed78c282e89b?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1576871337622-98d48d1cf531?w=700&q=80", tag: "New" },
  { id: "p9", name: "Shadow Cell Short", collection: "Drop 002 · Shadow Cell", cat: "drop002", price: 990, image: "https://images.unsplash.com/photo-1591195853828-11db59a44f6b?w=700&q=80", hoverImage: "https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?w=700&q=80", lowStock: 3 },
];

const CollectionPage = ({ onOpen }) => {
  const [cats, setCats] = React.useState(new Set());
  const [avail, setAvail] = React.useState(new Set());
  const [maxPrice, setMaxPrice] = React.useState(3000);
  const [sort, setSort] = React.useState("featured");

  const toggle = (setter) => (val) => setter((prev) => {
    const s = new Set(prev); s.has(val) ? s.delete(val) : s.add(val); return s;
  });
  const clearAll = () => { setCats(new Set()); setAvail(new Set()); setMaxPrice(3000); };

  let list = SM_CATALOGUE.filter((p) => {
    if (cats.size && !cats.has(p.cat)) return false;
    if (avail.has("instock") && p.soldOut) return false;
    if (avail.has("soldout") && !p.soldOut) return false;
    if (p.price > maxPrice) return false;
    return true;
  });
  list = [...list].sort((a, b) => {
    if (sort === "low") return a.price - b.price;
    if (sort === "high") return b.price - a.price;
    if (sort === "name") return a.name.localeCompare(b.name);
    return 0;
  });

  const activeCount = cats.size + avail.size + (maxPrice < 3000 ? 1 : 0);

  return (
    <main style={{ padding: "0 28px 80px" }}>
      {/* Masthead */}
      <section style={{ padding: "44px 0 28px", borderBottom: "1px solid var(--border-default)" }}>
        <Kicker style={{ display: "block", marginBottom: 12 }}>Shop all — {SM_CATALOGUE.length} pieces</Kicker>
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(40px, 6vw, 64px)", color: "var(--fg-heading)", margin: 0, lineHeight: 0.95 }}>The Collection</h1>
      </section>

      <div style={{ display: "grid", gridTemplateColumns: "220px 1fr", gap: 36, paddingTop: 28 }}>
        {/* Filter rail */}
        <aside style={{ alignSelf: "start", position: "sticky", top: 88 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
            <Kicker>Filter{activeCount > 0 ? ` · ${activeCount}` : ""}</Kicker>
            {activeCount > 0 && <button onClick={clearAll} style={linkBtn}>Clear</button>}
          </div>

          <FilterBlock label="Category" options={[
            { v: "drop002", l: "Drop 002" }, { v: "core", l: "Core" }, { v: "access", l: "Accessories" },
          ]} selected={cats} onToggle={toggle(setCats)} counts={{
            drop002: SM_CATALOGUE.filter(p => p.cat === "drop002").length,
            core: SM_CATALOGUE.filter(p => p.cat === "core").length,
            access: SM_CATALOGUE.filter(p => p.cat === "access").length,
          }} />

          <FilterBlock label="Availability" options={[
            { v: "instock", l: "In stock" }, { v: "soldout", l: "Sold out" },
          ]} selected={avail} onToggle={toggle(setAvail)} />

          <div style={{ marginBottom: 20 }}>
            <Kicker style={{ display: "block", marginBottom: 12 }}>Max price</Kicker>
            <input type="range" min="450" max="3000" step="50" value={maxPrice}
              onChange={(e) => setMaxPrice(+e.target.value)}
              style={{ width: "100%", accentColor: "var(--primary)" }} />
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--fg-heading)", marginTop: 6 }}>Up to R{maxPrice.toLocaleString("en-ZA")}</div>
          </div>
        </aside>

        {/* Grid + toolbar */}
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
            <Kicker>{list.length} result{list.length === 1 ? "" : "s"}</Kicker>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <Kicker style={{ fontSize: 10 }}>Sort</Kicker>
              <select value={sort} onChange={(e) => setSort(e.target.value)}
                style={{ background: "var(--bg-surface)", color: "var(--fg-heading)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", padding: "6px 10px", fontFamily: "var(--font-mono)", fontSize: 12, cursor: "pointer" }}>
                <option value="featured">Featured</option>
                <option value="low">Price · low to high</option>
                <option value="high">Price · high to low</option>
                <option value="name">Name · A–Z</option>
              </select>
            </label>
          </div>

          {list.length === 0 ? (
            <div style={{ padding: "80px 0", textAlign: "center" }}>
              <Kicker style={{ display: "block", marginBottom: 12 }}>Nothing matches</Kicker>
              <SMButton variant="outline" onClick={clearAll}>Clear filters</SMButton>
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 24 }}>
              {list.map((p) => <ProductCard key={p.id} product={p} onOpen={onOpen} />)}
            </div>
          )}
        </div>
      </div>
    </main>
  );
};

const FilterBlock = ({ label, options, selected, onToggle, counts }) => (
  <div style={{ marginBottom: 22, paddingBottom: 20, borderBottom: "1px solid var(--border-default)" }}>
    <Kicker style={{ display: "block", marginBottom: 12 }}>{label}</Kicker>
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      {options.map((o) => {
        const on = selected.has(o.v);
        return (
          <label key={o.v} style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 0", cursor: "pointer" }}>
            <span style={{ width: 16, height: 16, flexShrink: 0, border: `1px solid ${on ? "var(--primary)" : "var(--border-strong)"}`, background: on ? "var(--primary)" : "transparent", borderRadius: "var(--radius-sm)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
              {on && <SMIcon name="check" size={12} color="var(--fg-on-primary)" />}
            </span>
            <input type="checkbox" checked={on} onChange={() => onToggle(o.v)} style={{ position: "absolute", opacity: 0, width: 0, height: 0 }} />
            <span style={{ flex: 1, fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--fg-body)" }}>{o.l}</span>
            {counts && <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--fg-muted)" }}>{counts[o.v]}</span>}
          </label>
        );
      })}
    </div>
  </div>
);
const linkBtn = { background: "transparent", border: 0, color: "var(--primary)", fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer", padding: 0 };

Object.assign(window, { SM_CATALOGUE, CollectionPage });
