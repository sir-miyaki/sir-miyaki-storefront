// Sir Miyaki — Content set: AboutPage, ContactPage, StockistsPage, SizeGuidePage.

/* ── About / Brand story ──────────────────────────────────────────────── */
const AboutPage = ({ onShop }) => (
  <main>
    {/* Full-bleed opener */}
    <section style={{ position: "relative", height: 460, overflow: "hidden", display: "flex", alignItems: "flex-end" }}>
      <img src="https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1500&q=80" alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.6 }} />
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, var(--bg-page) 4%, transparent 60%)" }} />
      <div style={{ position: "relative", padding: "0 28px 44px" }}>
        <Kicker style={{ display: "block", marginBottom: 14 }}>Est. 2026 · Johannesburg</Kicker>
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(44px, 7vw, 88px)", color: "var(--fg-heading)", margin: 0, lineHeight: 0.92 }}>We make few<br/>things, slowly.</h1>
      </div>
    </section>

    <section style={{ padding: "64px 28px", maxWidth: 720, margin: "0 auto" }}>
      <p style={{ fontFamily: "var(--font-display)", fontSize: 26, color: "var(--fg-heading)", lineHeight: 1.4, margin: "0 0 28px" }}>
        Sir Miyaki began with a refusal — to chase the calendar, to follow the hype, to make more than we could stand behind.
      </p>
      {[
        "Every piece is cut to a line, dyed to a shadow, numbered and released once. When a drop sells through it is archived, never restocked. What's left is a small, honest record of the work.",
        "We cut, dye and finish in Johannesburg, working with a single mill and a team we know by name. Heavyweight cottons, technical nylons, tonal embroidery — built to outlast the season that made them.",
      ].map((p, i) => <p key={i} style={{ fontFamily: "var(--font-sans)", fontSize: 16, color: "var(--fg-body)", lineHeight: 1.8, margin: "0 0 24px" }}>{p}</p>)}
    </section>

    {/* Pillars */}
    <section style={{ padding: "0 28px 64px", maxWidth: 1100, margin: "0 auto" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 24 }}>
        {[
          ["inventory_2", "Numbered runs", "80–120 pieces per chapter. Sold through, then archived."],
          ["location_on", "Made in Joburg", "Cut, dyed and finished locally, end to end."],
          ["bolt", "Built to last", "480gsm cottons and technical fabrics, made to outlive the hype."],
        ].map(([ic, t, b]) => (
          <div key={t} style={{ padding: "24px 22px", border: "1px solid var(--border-default)", borderRadius: "var(--radius-md)" }}>
            <SMIcon name={ic} size={24} color="var(--primary)" />
            <h3 style={{ fontFamily: "var(--font-display)", fontSize: 22, color: "var(--fg-heading)", margin: "14px 0 8px" }}>{t}</h3>
            <p style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--fg-body)", lineHeight: 1.6, margin: 0 }}>{b}</p>
          </div>
        ))}
      </div>
      <div style={{ textAlign: "center", marginTop: 48 }}><SMButton variant="solid" size="lg" iconAfter="arrow_forward" onClick={onShop}>Shop the collection</SMButton></div>
    </section>
  </main>
);

/* ── Contact ──────────────────────────────────────────────────────────── */
const ContactPage = () => {
  const [sent, setSent] = React.useState(false);
  return (
    <main>
      <PageHead kicker="Contact" title="Say hello" sub="Questions on sizing, orders or wholesale — we read every message and reply within one working day." />
      <section style={{ padding: "32px 28px 80px", maxWidth: 1100, margin: "0 auto" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 48 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            {[["mail", "Email", "studio@sirmiyaki.co.za"], ["call", "Phone", "+27 11 000 0000"], ["schedule", "Hours", "Mon–Fri · 09:00–17:00 SAST"], ["location_on", "Studio", "12 Fox Street, Maboneng, Johannesburg"]].map(([ic, k, v]) => (
              <div key={k} style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                <SMIcon name={ic} size={20} color="var(--primary)" />
                <div><Kicker style={{ fontSize: 10, display: "block", marginBottom: 4 }}>{k}</Kicker><span style={{ fontFamily: "var(--font-sans)", fontSize: 14, color: "var(--fg-heading)" }}>{v}</span></div>
              </div>
            ))}
          </div>
          <div>
            {sent ? (
              <div style={{ padding: "40px 0" }}><Kicker color="var(--primary)" style={{ display: "block", marginBottom: 10 }}>Message sent</Kicker><p style={{ color: "var(--fg-body)", fontSize: 14 }}>Thanks — we'll be in touch within a working day.</p></div>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); setSent(true); }} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <SMField label="Name" value="" onChange={() => {}} placeholder="Your name" />
                <SMField label="Email" type="email" value="" onChange={() => {}} placeholder="you@email.com" />
                <label style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  <Kicker style={{ fontSize: 10 }}>Message</Kicker>
                  <textarea rows={5} placeholder="How can we help?" style={{ padding: "12px 14px", background: "var(--bg-surface)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", color: "var(--fg-heading)", fontFamily: "var(--font-sans)", fontSize: 14, outline: "none", resize: "vertical" }} />
                </label>
                <SMButton variant="solid" size="lg">Send message</SMButton>
              </form>
            )}
          </div>
        </div>
      </section>
    </main>
  );
};

/* ── Stockists ────────────────────────────────────────────────────────── */
const StockistsPage = () => {
  const stockists = [
    { city: "Johannesburg", name: "The Stable — Maboneng", addr: "12 Fox Street", note: "Flagship · full range" },
    { city: "Cape Town", name: "Unknown Union", addr: "Cavendish, Claremont", note: "Selected drops" },
    { city: "Durban", name: "Glasshouse", addr: "Florida Road", note: "Core line" },
    { city: "Pretoria", name: "Cool Runnings", addr: "Brooklyn Mall", note: "Accessories" },
    { city: "Online", name: "sirmiyaki.co.za", addr: "Ships nationwide", note: "Full range + drops" },
  ];
  return (
    <main>
      <PageHead kicker="Find us" title="Stockists" sub="Stocked in five locations across South Africa, plus the full range online." />
      <section style={{ padding: "32px 28px 80px", maxWidth: 760, margin: "0 auto" }}>
        {stockists.map((s) => (
          <div key={s.name} style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "16px 24px", flexWrap: "wrap", padding: "22px 0", borderBottom: "1px solid var(--border-default)" }}>
            <div style={{ flex: "1 1 240px", minWidth: 0 }}>
              <Kicker style={{ display: "block", marginBottom: 8 }}>{s.city}</Kicker>
              <div style={{ fontFamily: "var(--font-display)", fontSize: 22, color: "var(--fg-heading)", lineHeight: 1.1, textWrap: "balance" }}>{s.name}</div>
              <div style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--fg-body)", marginTop: 4 }}>{s.addr}</div>
            </div>
            <div style={{ flexShrink: 0 }}><Tag tone="soft">{s.note}</Tag></div>
          </div>
        ))}
      </section>
    </main>
  );
};

/* ── Size guide ───────────────────────────────────────────────────────── */
const SizeGuidePage = () => {
  const rows = [["XS", "44", "66", "40"], ["S", "47", "68", "42"], ["M", "50", "70", "44"], ["L", "53", "72", "46"], ["XL", "56", "74", "48"]];
  return (
    <main>
      <PageHead kicker="Fit" title="Size guide" sub="Our cuts run boxy with a dropped shoulder. Between sizes? Size down for a cleaner line, up for volume." />
      <section style={{ padding: "32px 28px 80px", maxWidth: 760, margin: "0 auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>{["Size", "Chest (cm)", "Length (cm)", "Sleeve (cm)"].map((h, i) => (
              <th key={h} style={{ textAlign: i === 0 ? "left" : "center", padding: "0 0 14px", fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--fg-muted)", borderBottom: "1px solid var(--border-strong)" }}>{h}</th>
            ))}</tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r[0]}>
                {r.map((c, i) => (
                  <td key={i} style={{ textAlign: i === 0 ? "left" : "center", padding: "16px 0", borderBottom: "1px solid var(--border-default)", fontFamily: i === 0 ? "var(--font-display)" : "var(--font-mono)", fontSize: i === 0 ? 18 : 14, color: i === 0 ? "var(--fg-heading)" : "var(--fg-body)" }}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ marginTop: 32, padding: "20px 22px", border: "1px solid var(--border-default)", borderRadius: "var(--radius-md)" }}>
          <Kicker style={{ display: "block", marginBottom: 10 }}>How to measure</Kicker>
          <p style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--fg-body)", lineHeight: 1.7, margin: 0 }}>Lay a garment that fits you flat. Measure chest pit-to-pit, length from the high shoulder point, sleeve from the shoulder seam. Compare against the table above — measurements are of the garment, not the body.</p>
        </div>
      </section>
    </main>
  );
};

Object.assign(window, { AboutPage, ContactPage, StockistsPage, SizeGuidePage });
