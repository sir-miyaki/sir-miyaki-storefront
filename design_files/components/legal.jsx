// Sir Miyaki — Legal/utility set: PolicyPage (Shipping/Returns/FAQ/Privacy/Terms), CookieBanner, NotFound.

const SM_POLICIES = {
  shipping: {
    kicker: "Help", title: "Shipping & returns",
    sections: [
      ["Shipping", "Free on orders over R1500. Below that, a flat R95 nationwide via The Courier Guy. Orders are collected within 2 working days; you'll get a tracking link the moment yours ships."],
      ["Delivery times", "Main centres 2–3 working days, regional 3–5. We don't ship on weekends or public holidays."],
      ["Returns", "14 days on unworn pieces with tags attached. Drops are final sale. Start a return from your account or email the studio."],
      ["Refunds", "Processed to your original payment method within 5 working days of us receiving the return."],
    ],
  },
  faq: {
    kicker: "Help", title: "FAQ",
    sections: [
      ["When do drops release?", "Chapters release roughly every six weeks, Fridays at 18:00 SAST. Join the list for first access."],
      ["Do you restock?", "No. Each chapter is numbered and released once. Sold through means archived."],
      ["What's your sizing like?", "Boxy with a dropped shoulder. See the size guide; between sizes, size down for a cleaner line."],
      ["Do you ship internationally?", "Currently South Africa only. International is coming — join the list to hear first."],
      ["How do I track my order?", "You'll get a Courier Guy tracking link by email when your order ships. It's also in your account."],
    ],
  },
  privacy: {
    kicker: "Legal", title: "Privacy notice",
    sections: [
      ["POPIA", "Sir Miyaki processes your personal information in line with the Protection of Personal Information Act (POPIA). We collect only what we need to fulfil your order and improve your experience."],
      ["What we collect", "Name, contact details, delivery address, and order history. Payment details are handled by our gateway (PayFast) and never touch our servers."],
      ["Your rights", "You may request access to, correction of, or deletion of your data at any time by emailing the studio. Our Information Officer is registered with the Information Regulator."],
      ["Cookies", "We use essential cookies to run the store and, with your consent, analytics cookies to understand traffic. Manage these any time via cookie settings."],
    ],
  },
  terms: {
    kicker: "Legal", title: "Terms of service",
    sections: [
      ["Orders", "An order is an offer to buy. We confirm by email once payment clears and stock is reserved. We may decline or cancel in rare cases (pricing errors, stock issues) with a full refund."],
      ["Pricing", "All prices are in South African Rand and include VAT. Shipping is shown at checkout."],
      ["Consumer rights", "Nothing in these terms limits your rights under the Consumer Protection Act."],
      ["Governing law", "These terms are governed by the laws of the Republic of South Africa."],
    ],
  },
};

const PolicyPage = ({ policy }) => {
  const p = SM_POLICIES[policy] || SM_POLICIES.shipping;
  return (
    <main>
      <PageHead kicker={p.kicker} title={p.title} />
      <section style={{ padding: "32px 28px 80px", maxWidth: 720, margin: "0 auto" }}>
        {p.sections.map(([h, b], i) => (
          <div key={i} style={{ padding: "24px 0", borderBottom: "1px solid var(--border-default)" }}>
            <h3 style={{ fontFamily: "var(--font-display)", fontSize: 24, color: "var(--fg-heading)", margin: "0 0 10px" }}>{h}</h3>
            <p style={{ fontFamily: "var(--font-sans)", fontSize: 15, color: "var(--fg-body)", lineHeight: 1.75, margin: 0 }}>{b}</p>
          </div>
        ))}
        <p style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--fg-muted)", marginTop: 28 }}>Last updated 06 Jun 2026 · This is practical guidance, not legal advice.</p>
      </section>
    </main>
  );
};

/* ── 404 ──────────────────────────────────────────────────────────────── */
const NotFound = ({ onShop }) => (
  <main>
    <section style={{ padding: "120px 28px", textAlign: "center" }}>
      <div style={{ fontFamily: "var(--font-display)", fontSize: "clamp(80px, 16vw, 180px)", color: "var(--fg-heading)", lineHeight: 0.9, margin: 0 }}>404</div>
      <Kicker style={{ display: "block", margin: "16px 0 28px" }}>This page sold out, or never existed</Kicker>
      <SMButton variant="solid" size="lg" iconAfter="arrow_forward" onClick={onShop}>Back to the collection</SMButton>
    </section>
  </main>
);

/* ── Cookie consent banner (POPIA opt-in) ─────────────────────────────── */
const CookieBanner = () => {
  const [open, setOpen] = React.useState(true);
  const [manage, setManage] = React.useState(false);
  if (!open) return null;
  return (
    <div style={{ position: "fixed", left: 16, right: 16, bottom: 16, zIndex: 70, maxWidth: 560, margin: "0 auto", background: "var(--bg-surface)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-3)", padding: "18px 20px" }}>
      <Kicker style={{ display: "block", marginBottom: 8 }}>Cookies</Kicker>
      <p style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--fg-body)", lineHeight: 1.6, margin: "0 0 14px" }}>
        We use essential cookies to run the store. With your consent we also use analytics to improve it. You can change this any time. <a href="#" onClick={(e) => e.preventDefault()} style={{ color: "var(--fg-heading)", textDecoration: "underline", textUnderlineOffset: 2 }}>Privacy notice</a>.
      </p>
      {manage && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, margin: "0 0 14px", padding: "12px 14px", background: "var(--bg-raised)", borderRadius: "var(--radius-sm)" }}>
          {[["Essential", true, true], ["Analytics", false, false], ["Marketing", false, false]].map(([l, on, locked]) => (
            <div key={l} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--fg-heading)" }}>{l}{locked ? " · required" : ""}</span>
              <span style={{ width: 34, height: 20, borderRadius: 999, background: on ? "var(--primary)" : "var(--border-strong)", position: "relative", flexShrink: 0 }}><span style={{ position: "absolute", top: 2, left: on ? 16 : 2, width: 16, height: 16, borderRadius: "50%", background: "#fff", transition: "left 150ms" }} /></span>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <SMButton variant="solid" size="sm" onClick={() => setOpen(false)}>Accept all</SMButton>
        <SMButton variant="outline" size="sm" onClick={() => setOpen(false)}>Reject all</SMButton>
        <SMButton variant="ghost" size="sm" onClick={() => setManage((m) => !m)}>{manage ? "Hide" : "Manage"}</SMButton>
      </div>
    </div>
  );
};

Object.assign(window, { SM_POLICIES, PolicyPage, NotFound, CookieBanner });
