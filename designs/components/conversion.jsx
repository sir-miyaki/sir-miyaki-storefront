// Sir Miyaki — Conversion set: CartPage, SearchOverlay, WishlistPage.

/* ── Full cart page ───────────────────────────────────────────────────── */
const CartPage = ({ items, onQty, onRemove, onShop, onCheckout }) => {
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const shipping = subtotal >= 1500 || subtotal === 0 ? 0 : 95;
  if (items.length === 0) {
    return (
      <main>
        <PageHead kicker="Bag" title="Your bag is empty" />
        <section style={{ padding: "32px 28px 80px", maxWidth: 1100, margin: "0 auto" }}>
          <SMButton variant="solid" size="lg" iconAfter="arrow_forward" onClick={onShop}>Shop the collection</SMButton>
        </section>
      </main>
    );
  }
  return (
    <main>
      <PageHead kicker={`Bag — ${items.length} item${items.length > 1 ? "s" : ""}`} title="Your bag" />
      <section style={{ padding: "32px 28px 80px", maxWidth: 1100, margin: "0 auto" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: 48, alignItems: "start" }}>
          <div>
            {items.map((it, idx) => (
              <div key={idx} style={{ display: "flex", gap: 20, padding: "22px 0", borderBottom: "1px solid var(--border-default)" }}>
                <div style={{ width: 96, aspectRatio: "3/4", borderRadius: "var(--radius-md)", overflow: "hidden", background: "var(--bg-raised)", flexShrink: 0 }}>
                  <img src={it.image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                    <div>
                      <div style={{ fontFamily: "var(--font-sans)", fontSize: 15, fontWeight: 600, color: "var(--fg-heading)" }}>{it.name}</div>
                      <Kicker style={{ fontSize: 10, display: "block", marginTop: 4 }}>Size {it.size} · {it.collection || "Sir Miyaki"}</Kicker>
                    </div>
                    <Price amount={it.price * it.qty} size={15} />
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16 }}>
                    <QuantityStepperMini value={it.qty} onChange={(v) => onQty(idx, v)} />
                    <button onClick={() => onRemove(idx)} style={{ background: "transparent", border: 0, color: "var(--fg-muted)", cursor: "pointer", fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase" }}>Remove</button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Summary */}
          <aside style={{ position: "sticky", top: 88, padding: "24px 22px", border: "1px solid var(--border-default)", borderRadius: "var(--radius-md)" }}>
            <Kicker style={{ display: "block", marginBottom: 18 }}>Summary</Kicker>
            {[["Subtotal", subtotal], ["Shipping", shipping]].map(([k, v]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
                <span style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--fg-body)" }}>{k}</span>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: "var(--fg-heading)" }}>{v === 0 ? "Free" : "R" + v.toLocaleString("en-ZA")}</span>
              </div>
            ))}
            <div style={{ display: "flex", justifyContent: "space-between", padding: "16px 0", marginTop: 6, borderTop: "1px solid var(--border-default)" }}>
              <span style={{ fontFamily: "var(--font-sans)", fontSize: 15, fontWeight: 700, color: "var(--fg-heading)" }}>Total</span>
              <Price amount={subtotal + shipping} size={18} />
            </div>
            <div style={{ display: "flex", gap: 8, margin: "8px 0 16px" }}>
              <input placeholder="Promo code" style={{ flex: 1, height: 40, padding: "0 12px", background: "var(--bg-surface)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", color: "var(--fg-heading)", fontFamily: "var(--font-mono)", fontSize: 12, outline: "none" }} />
              <SMButton variant="outline" size="sm">Apply</SMButton>
            </div>
            <SMButton variant="solid" full size="lg" iconAfter="lock" onClick={onCheckout}>Secure checkout</SMButton>
            <Kicker style={{ fontSize: 9, textAlign: "center", display: "block", marginTop: 12 }}>Shopify checkout · PayFast · The Courier Guy</Kicker>
          </aside>
        </div>
      </section>
    </main>
  );
};

/* ── Search overlay ───────────────────────────────────────────────────── */
const SearchOverlay = ({ open, onClose, onOpenProduct }) => {
  const [q, setQ] = React.useState("");
  const inputRef = React.useRef(null);
  React.useEffect(() => { if (open) { setQ(""); setTimeout(() => inputRef.current?.focus(), 0); } }, [open]);
  React.useEffect(() => {
    if (!open) return;
    const h = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", h); return () => document.removeEventListener("keydown", h);
  }, [open]);
  if (!open) return null;
  const pool = (typeof SM_CATALOGUE !== "undefined" ? SM_CATALOGUE : SM_PRODUCTS);
  const results = q.trim() ? pool.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()) || p.collection.toLowerCase().includes(q.toLowerCase())) : [];
  const suggestions = ["Shadow Cell", "Hoodie", "Cargo", "Accessories", "Drop 002"];
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 80, background: "color-mix(in srgb, var(--bg-page) 88%, transparent)", backdropFilter: "blur(8px)", display: "flex", justifyContent: "center", paddingTop: "10vh" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 680, padding: "0 24px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, borderBottom: "1px solid var(--border-strong)", paddingBottom: 16 }}>
          <SMIcon name="search" size={22} color="var(--fg-muted)" />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the collection…"
            style={{ flex: 1, border: 0, outline: 0, background: "transparent", color: "var(--fg-heading)", fontFamily: "var(--font-display)", fontSize: 28 }} />
          <button onClick={onClose} style={{ background: "transparent", border: 0, color: "var(--fg-muted)", cursor: "pointer" }}><SMIcon name="close" size={22} /></button>
        </div>
        {!q.trim() ? (
          <div style={{ paddingTop: 24 }}>
            <Kicker style={{ display: "block", marginBottom: 14 }}>Popular</Kicker>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {suggestions.map((s) => <button key={s} onClick={() => setQ(s)} style={{ padding: "6px 12px", borderRadius: "var(--radius-pill)", border: "1px solid var(--border-strong)", background: "transparent", color: "var(--fg-body)", fontFamily: "var(--font-mono)", fontSize: 12, cursor: "pointer" }}>{s}</button>)}
            </div>
          </div>
        ) : (
          <div style={{ paddingTop: 20, maxHeight: "60vh", overflow: "auto" }}>
            <Kicker style={{ display: "block", marginBottom: 14 }}>{results.length} result{results.length === 1 ? "" : "s"}</Kicker>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {results.map((p) => (
                <a key={p.id} href="#" onClick={(e) => { e.preventDefault(); onClose(); onOpenProduct(p); }} style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 8px", borderRadius: "var(--radius-sm)", textDecoration: "none" }}
                  onMouseEnter={(e) => e.currentTarget.style.background = "var(--bg-raised)"} onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}>
                  <div style={{ width: 44, height: 56, borderRadius: "var(--radius-sm)", overflow: "hidden", background: "var(--bg-raised)", flexShrink: 0 }}><img src={p.image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /></div>
                  <div style={{ flex: 1 }}><div style={{ fontFamily: "var(--font-sans)", fontSize: 14, fontWeight: 600, color: "var(--fg-heading)" }}>{p.name}</div><Kicker style={{ fontSize: 10 }}>{p.collection}</Kicker></div>
                  <Price amount={p.price} size={13} />
                </a>
              ))}
              {results.length === 0 && <Kicker style={{ padding: "24px 0" }}>No matches for "{q}"</Kicker>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ── Wishlist ─────────────────────────────────────────────────────────── */
const WishlistPage = ({ items, onOpen, onRemove, onShop }) => {
  const pool = (typeof SM_CATALOGUE !== "undefined" ? SM_CATALOGUE : SM_PRODUCTS);
  const list = pool.filter((p) => items.includes(p.id));
  return (
    <main>
      <PageHead kicker={`Saved — ${list.length} piece${list.length === 1 ? "" : "s"}`} title="Wishlist" />
      <section style={{ padding: "32px 28px 80px" }}>
        {list.length === 0 ? (
          <div style={{ textAlign: "center", padding: "48px 0" }}>
            <Kicker style={{ display: "block", marginBottom: 16 }}>Nothing saved yet</Kicker>
            <SMButton variant="outline" onClick={onShop}>Browse the collection</SMButton>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 24 }}>
            {list.map((p) => (
              <div key={p.id} style={{ position: "relative" }}>
                <button onClick={() => onRemove(p.id)} style={{ position: "absolute", top: 10, right: 10, zIndex: 2, width: 32, height: 32, borderRadius: "var(--radius-pill)", border: "1px solid var(--border-strong)", background: "color-mix(in srgb, var(--bg-page) 70%, transparent)", color: "var(--fg-heading)", cursor: "pointer", backdropFilter: "blur(6px)" }}><SMIcon name="close" size={15} /></button>
                <ProductCard product={p} onOpen={onOpen} />
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
};

Object.assign(window, { CartPage, SearchOverlay, WishlistPage });
