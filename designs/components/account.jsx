// Sir Miyaki — Account set: shared Field, AuthPage, AccountDashboard, OrderConfirmation.

/* Shared form field (mono label, square input) — exported for reuse */
const SMField = ({ label, type = "text", value, onChange, placeholder, full = true }) => (
  <label style={{ display: "flex", flexDirection: "column", gap: 7, width: full ? "100%" : "auto" }}>
    <Kicker style={{ fontSize: 10 }}>{label}</Kicker>
    <input type={type} value={value || ""} onChange={(e) => onChange?.(e.target.value)} placeholder={placeholder}
      style={{ height: 46, padding: "0 14px", background: "var(--bg-surface)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", color: "var(--fg-heading)", fontFamily: "var(--font-sans)", fontSize: 14, outline: "none" }} />
  </label>
);

const PageHead = ({ kicker, title, sub, max = 1100 }) => (
  <section style={{ padding: "48px 28px 0" }}>
    <div style={{ maxWidth: max, margin: "0 auto" }}>
      <Kicker style={{ display: "block", marginBottom: 14 }}>{kicker}</Kicker>
      <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(40px, 6vw, 64px)", color: "var(--fg-heading)", margin: 0, lineHeight: 0.95 }}>{title}</h1>
      {sub && <p style={{ fontFamily: "var(--font-sans)", fontSize: 15, color: "var(--fg-body)", lineHeight: 1.6, margin: "18px 0 0", maxWidth: 520 }}>{sub}</p>}
    </div>
  </section>
);

/* ── Auth (Login / Register toggle) ───────────────────────────────────── */
const AuthPage = ({ onSignIn }) => {
  const [mode, setMode] = React.useState("login");
  const [email, setEmail] = React.useState("");
  const [pw, setPw] = React.useState("");
  return (
    <main>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", minHeight: "70vh" }}>
        {/* Brand pane */}
        <aside style={{ position: "relative", overflow: "hidden", display: "flex", alignItems: "flex-end", padding: 40 }}>
          <img src="https://images.unsplash.com/photo-1483985988355-763728e1935b?w=900&q=80" alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.55 }} />
          <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, var(--bg-page), transparent 60%)" }} />
          <div style={{ position: "relative" }}>
            <Kicker style={{ display: "block", marginBottom: 10 }}>Members</Kicker>
            <h2 style={{ fontFamily: "var(--font-display)", fontSize: 40, color: "var(--fg-heading)", margin: 0, lineHeight: 1 }}>First access to<br/>every drop.</h2>
          </div>
        </aside>
        {/* Form pane */}
        <section style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 40 }}>
          <form onSubmit={(e) => { e.preventDefault(); onSignIn(); }} style={{ width: "100%", maxWidth: 360, display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", gap: 0, marginBottom: 4 }}>
              {["login", "register"].map((m) => (
                <button key={m} type="button" onClick={() => setMode(m)} style={{
                  flex: 1, height: 40, background: "transparent", border: 0, borderBottom: `2px solid ${mode === m ? "var(--fg-heading)" : "var(--border-default)"}`,
                  color: mode === m ? "var(--fg-heading)" : "var(--fg-muted)", fontFamily: "var(--font-mono)", fontSize: 12, letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer",
                }}>{m === "login" ? "Sign in" : "Create"}</button>
              ))}
            </div>
            {mode === "register" && <SMField label="Name" value="" onChange={() => {}} placeholder="Your name" />}
            <SMField label="Email" type="email" value={email} onChange={setEmail} placeholder="you@email.com" />
            <SMField label="Password" type="password" value={pw} onChange={setPw} placeholder="••••••••" />
            {mode === "login" && <a href="#" onClick={(e) => e.preventDefault()} style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--fg-muted)", textAlign: "right", textDecoration: "underline", textUnderlineOffset: 3 }}>Forgot password?</a>}
            <SMButton variant="solid" full size="lg">{mode === "login" ? "Sign in" : "Create account"}</SMButton>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ flex: 1, height: 1, background: "var(--border-default)" }} /><Kicker style={{ fontSize: 9 }}>or</Kicker><span style={{ flex: 1, height: 1, background: "var(--border-default)" }} />
            </div>
            <SMButton variant="outline" full size="lg" icon="mail">Continue with email link</SMButton>
            <Kicker style={{ fontSize: 9, textAlign: "center", lineHeight: 1.6 }}>By continuing you agree to our Terms & POPIA privacy notice.</Kicker>
          </form>
        </section>
      </div>
    </main>
  );
};

/* ── Account dashboard ────────────────────────────────────────────────── */
const AccountDashboard = ({ onSignOut, onShop }) => {
  const [tab, setTab] = React.useState("orders");
  const orders = [
    { id: "SM-10428", date: "02 Jun 2026", total: 3340, status: "Shipped", items: 2, tone: "positive" },
    { id: "SM-10391", date: "18 May 2026", total: 690, status: "Delivered", items: 1, tone: "neutral" },
    { id: "SM-10355", date: "14 Mar 2026", total: 1850, status: "Delivered", items: 1, tone: "neutral" },
  ];
  return (
    <main>
      <PageHead kicker="Account" title="Mia Park" sub="mia.park@email.com · Member since 2026" />
      <section style={{ padding: "32px 28px 80px", maxWidth: 1100, margin: "0 auto" }}>
        <div style={{ display: "grid", gridTemplateColumns: "200px 1fr", gap: 40 }}>
          <aside style={{ display: "flex", flexDirection: "column", gap: 2, alignSelf: "start" }}>
            {[["orders", "Orders"], ["addresses", "Addresses"], ["returns", "Returns"], ["details", "Details"]].map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} style={{
                textAlign: "left", padding: "10px 14px", borderRadius: "var(--radius-sm)", border: 0, cursor: "pointer",
                background: tab === k ? "var(--bg-raised)" : "transparent",
                color: tab === k ? "var(--fg-heading)" : "var(--fg-muted)",
                fontFamily: "var(--font-sans)", fontSize: 13, fontWeight: tab === k ? 700 : 500,
              }}>{l}</button>
            ))}
            <button onClick={onSignOut} style={{ textAlign: "left", padding: "10px 14px", marginTop: 8, border: 0, background: "transparent", color: "var(--fg-muted)", fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer" }}>Sign out</button>
          </aside>

          <div>
            {tab === "orders" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {orders.map((o) => (
                  <div key={o.id} style={{ display: "flex", alignItems: "center", gap: 18, padding: "18px 20px", border: "1px solid var(--border-default)", borderRadius: "var(--radius-md)" }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: "var(--fg-heading)", fontWeight: 500 }}>{o.id}</div>
                      <Kicker style={{ fontSize: 10 }}>{o.date} · {o.items} item{o.items > 1 ? "s" : ""}</Kicker>
                    </div>
                    <Tag tone={o.tone === "positive" ? "live" : "soft"}>{o.status}</Tag>
                    <Price amount={o.total} size={14} />
                    <SMButton variant="ghost" size="sm" iconAfter="arrow_forward">View</SMButton>
                  </div>
                ))}
              </div>
            )}
            {tab === "addresses" && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                {[["Default", "12 Fox Street, Maboneng", "Johannesburg, 2094"], ["Work", "4 Keyes Avenue, Rosebank", "Johannesburg, 2196"]].map(([t, a, b]) => (
                  <div key={t} style={{ padding: "18px 20px", border: "1px solid var(--border-default)", borderRadius: "var(--radius-md)" }}>
                    <Tag tone="soft">{t}</Tag>
                    <p style={{ fontFamily: "var(--font-sans)", fontSize: 14, color: "var(--fg-body)", lineHeight: 1.6, margin: "12px 0 0" }}>{a}<br/>{b}</p>
                  </div>
                ))}
              </div>
            )}
            {tab === "returns" && (
              <div style={{ padding: "48px 0", textAlign: "center" }}>
                <Kicker style={{ display: "block", marginBottom: 12 }}>No active returns</Kicker>
                <p style={{ color: "var(--fg-muted)", fontSize: 13, marginBottom: 20 }}>14-day returns on unworn pieces. Drops are final sale.</p>
                <SMButton variant="outline" onClick={onShop}>Start a return</SMButton>
              </div>
            )}
            {tab === "details" && (
              <div style={{ maxWidth: 380, display: "flex", flexDirection: "column", gap: 16 }}>
                <SMField label="Name" value="Mia Park" onChange={() => {}} />
                <SMField label="Email" value="mia.park@email.com" onChange={() => {}} />
                <SMField label="Phone" value="+27 82 000 0000" onChange={() => {}} />
                <SMButton variant="solid">Save changes</SMButton>
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
};

/* ── Order confirmation ───────────────────────────────────────────────── */
const OrderConfirmation = ({ onShop, order }) => {
  const orderNo = "SM-" + (10430 + Math.floor(Math.random() * 60));
  const email = order?.contact?.email || "mia.park@email.com";
  const items = order?.items || [];
  const count = items.reduce((s, i) => s + i.qty, 0) || 2;
  const total = order?.total || 3340;
  const delivNote = order?.delivery?.note || "2–4 days";
  return (
  <main>
    <section style={{ padding: "80px 28px", textAlign: "center", maxWidth: 560, margin: "0 auto" }}>
      <span style={{ display: "inline-flex", width: 56, height: 56, borderRadius: "50%", border: "1px solid var(--primary)", alignItems: "center", justifyContent: "center", marginBottom: 24 }}>
        <SMIcon name="check" size={26} color="var(--primary)" />
      </span>
      <Kicker style={{ display: "block", marginBottom: 14 }}>Order {orderNo} · Confirmed</Kicker>
      <h1 style={{ fontFamily: "var(--font-display)", fontSize: 48, color: "var(--fg-heading)", margin: "0 0 16px", lineHeight: 1 }}>Thank you.</h1>
      <p style={{ fontFamily: "var(--font-sans)", fontSize: 15, color: "var(--fg-body)", lineHeight: 1.7, margin: "0 0 28px" }}>
        We've emailed your receipt to {email}. {order?.delivery?.id === "collect" ? "Your order will be ready to collect from the Maboneng studio within 24 hours." : "The Courier Guy will collect within 2 working days — you'll get a tracking link the moment it ships."}
      </p>
      <div style={{ display: "flex", gap: 24, justifyContent: "center", padding: "20px 0", borderTop: "1px solid var(--border-default)", borderBottom: "1px solid var(--border-default)", marginBottom: 28 }}>
        {[["Total", "R" + total.toLocaleString("en-ZA")], ["Items", String(count)], ["Delivery", delivNote]].map(([k, v]) => (
          <div key={k}><Kicker style={{ fontSize: 10, display: "block", marginBottom: 4 }}>{k}</Kicker><span style={{ fontFamily: "var(--font-mono)", fontSize: 14, color: "var(--fg-heading)" }}>{v}</span></div>
        ))}
      </div>
      <SMButton variant="solid" size="lg" iconAfter="arrow_forward" onClick={onShop}>Continue shopping</SMButton>
    </section>
  </main>
  );
};

Object.assign(window, { SMField, PageHead, AuthPage, AccountDashboard, OrderConfirmation });
