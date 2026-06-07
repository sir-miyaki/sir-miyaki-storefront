// Sir Miyaki — Lookbook (editorial masonry + shoppable looks). Theme-agnostic.

const SM_LOOKS = [
  { id: "l1", n: "01", title: "First Light", credit: "Shadow Cell Hoodie · Ronin Cargo", image: "https://images.unsplash.com/photo-1551232864-3f0890e580d9?w=900&q=80", span: "tall" },
  { id: "l2", n: "02", title: "Rooftop", credit: "Cell Division Jacket", image: "https://images.unsplash.com/photo-1490114538077-0a7f8cb49891?w=700&q=80", span: "wide" },
  { id: "l3", n: "03", title: "Static", credit: "Static Crew Knit · Grid Beanie", image: "https://images.unsplash.com/photo-1488161628813-04466f872be2?w=700&q=80", span: "reg" },
  { id: "l4", n: "04", title: "Negative Space", credit: "Meridian Tee — Bone", image: "https://images.unsplash.com/photo-1487222477894-8943e31ef7b2?w=700&q=80", span: "reg" },
  { id: "l5", n: "05", title: "Concrete", credit: "Ronin Cargo Pant", image: "https://images.unsplash.com/photo-1469334031218-e382a71b716b?w=700&q=80", span: "tall" },
  { id: "l6", n: "06", title: "After Dark", credit: "Shadow Cell Hoodie", image: "https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=900&q=80", span: "wide" },
];

const LookbookPage = ({ onShop }) => {
  return (
    <main>
      {/* Full-bleed opener */}
      <section style={{ position: "relative", height: 520, overflow: "hidden", display: "flex", alignItems: "flex-end" }}>
        <img src="https://images.unsplash.com/photo-1483985988355-763728e1935b?w=1500&q=80" alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.7 }} />
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, var(--bg-page) 4%, transparent 55%)" }} />
        <div style={{ position: "relative", padding: "0 28px 48px" }}>
          <Kicker style={{ display: "block", marginBottom: 16 }}>Lookbook — Chapter 02</Kicker>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(48px, 8vw, 104px)", color: "var(--fg-heading)", margin: 0, lineHeight: 0.9 }}>
            Shadow Cell
          </h1>
          <p style={{ fontFamily: "var(--font-sans)", fontSize: 15, color: "var(--fg-body)", maxWidth: 460, lineHeight: 1.6, margin: "20px 0 0" }}>
            Shot over one morning in Maboneng, Johannesburg. Twelve looks, 120 pieces, one colour.
          </p>
        </div>
      </section>

      {/* Editorial masonry */}
      <section style={{ padding: "56px 28px 32px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gridAutoRows: "260px", gap: 20 }}>
          {SM_LOOKS.map((look) => (
            <LookTile key={look.id} look={look} onShop={onShop} />
          ))}
        </div>
      </section>

      {/* Credits + CTA */}
      <section style={{ padding: "40px 28px 80px", borderTop: "1px solid var(--border-default)", textAlign: "center" }}>
        <Kicker style={{ display: "block", marginBottom: 18 }}>Credits</Kicker>
        <p style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--fg-body)", lineHeight: 1.9, margin: "0 auto 28px", maxWidth: 520 }}>
          Photography — K. Mokoena · Styling — Studio · Location — Maboneng Precinct, JHB ·<br/>
          Models — Themba, Naledi, Sipho · Production — Sir Miyaki
        </p>
        <SMButton variant="solid" size="lg" iconAfter="arrow_forward" onClick={onShop}>Shop the looks</SMButton>
      </section>
    </main>
  );
};

const LookTile = ({ look, onShop }) => {
  const [hover, setHover] = React.useState(false);
  const span = {
    tall: { gridRow: "span 2" },
    wide: { gridColumn: "span 2" },
    reg: {},
  }[look.span] || {};
  return (
    <div
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onClick={onShop}
      style={{ position: "relative", overflow: "hidden", borderRadius: "var(--radius-md)", background: "var(--bg-raised)", cursor: "pointer", ...span }}>
      <img src={look.image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", transition: "transform 700ms cubic-bezier(0.4,0,0.2,1)", transform: hover ? "scale(1.05)" : "scale(1)" }} />
      {/* Number watermark */}
      <span style={{ position: "absolute", top: 14, left: 16, fontFamily: "var(--font-mono)", fontSize: 12, letterSpacing: "0.2em", color: "var(--fg-on-dark)", mixBlendMode: "difference" }}>{look.n}</span>
      {/* Hover credit bar */}
      <div style={{
        position: "absolute", left: 0, right: 0, bottom: 0,
        padding: "18px 16px 14px",
        background: "linear-gradient(to top, rgba(13,13,13,0.85), transparent)",
        transform: hover ? "translateY(0)" : "translateY(4px)",
        opacity: hover ? 1 : 0.85, transition: "all 280ms",
      }}>
        <div style={{ fontFamily: "var(--font-display)", fontSize: 22, color: "#f5f5f5", lineHeight: 1 }}>{look.title}</div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 6 }}>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(245,245,245,0.7)" }}>{look.credit}</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.1em", textTransform: "uppercase", color: "#f5f5f5", opacity: hover ? 1 : 0, transition: "opacity 200ms" }}>
            Shop <SMIcon name="arrow_forward" size={12} color="#f5f5f5" />
          </span>
        </div>
      </div>
    </div>
  );
};

Object.assign(window, { SM_LOOKS, LookbookPage, LookTile });
