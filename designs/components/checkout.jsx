// Sir Miyaki — Checkout. Real multi-step flow: contact → shipping → delivery → payment.
// Mock validation + order summary. onPlace(order) fires the confirmation.

const DELIVERY_OPTS = [
  { id: "standard", label: "Standard — The Courier Guy", note: "2–4 working days", price: 95 },
  { id: "express", label: "Express — overnight", note: "Next working day", price: 180 },
  { id: "collect", label: "Collect — Maboneng studio", note: "Ready in 24h · 12 Fox St", price: 0 },
];

const CheckoutField = ({ label, value, onChange, placeholder, type = "text", error, half = false, autoComplete }) => (
  <label style={{ display: "flex", flexDirection: "column", gap: 7, flex: half ? "1 1 0" : "1 1 100%", minWidth: half ? 0 : "100%" }}>
    <Kicker style={{ fontSize: 10 }}>{label}</Kicker>
    <input type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete}
      style={{ height: 46, padding: "0 14px", background: "var(--bg-surface)", border: `1px solid ${error ? "var(--primary)" : "var(--border-strong)"}`, borderRadius: "var(--radius-sm)", color: "var(--fg-heading)", fontFamily: "var(--font-sans)", fontSize: 14, outline: "none" }} />
    {error && <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--primary)" }}>{error}</span>}
  </label>
);

const CheckoutStep = ({ n, title, children, done, active, onEdit }) => (
  <div style={{ borderBottom: "1px solid var(--border-default)", padding: "24px 0" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: active ? 20 : 0 }}>
      <span style={{ width: 26, height: 26, borderRadius: "50%", border: `1px solid ${active || done ? "var(--fg-heading)" : "var(--border-strong)"}`, background: done ? "var(--fg-heading)" : "transparent", color: done ? "var(--bg-page)" : active ? "var(--fg-heading)" : "var(--fg-muted)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontFamily: "var(--font-mono)", fontSize: 12, flexShrink: 0 }}>
        {done ? <SMIcon name="check" size={14} /> : n}
      </span>
      <h3 style={{ fontFamily: "var(--font-display)", fontSize: 24, color: active || done ? "var(--fg-heading)" : "var(--fg-muted)", margin: 0, flex: 1 }}>{title}</h3>
      {done && !active && <button onClick={onEdit} style={{ background: "transparent", border: 0, color: "var(--fg-muted)", cursor: "pointer", fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase" }}>Edit</button>}
    </div>
    {active && <div style={{ paddingLeft: 38 }}>{children}</div>}
  </div>
);

const CheckoutPage = ({ items, onPlace, onShop }) => {
  const [step, setStep] = React.useState(1);
  const [contact, setContact] = React.useState({ email: "", phone: "" });
  const [ship, setShip] = React.useState({ first: "", last: "", addr: "", city: "", code: "", province: "" });
  const [delivery, setDelivery] = React.useState("standard");
  const [pay, setPay] = React.useState({ name: "", card: "", exp: "", cvv: "" });
  const [errors, setErrors] = React.useState({});
  const [placing, setPlacing] = React.useState(false);

  if (!items.length) {
    return (
      <main>
        <PageHead kicker="Checkout" title="Nothing to check out" />
        <section style={{ padding: "32px 28px 80px", maxWidth: 1100, margin: "0 auto" }}>
          <SMButton variant="solid" size="lg" iconAfter="arrow_forward" onClick={onShop}>Back to the collection</SMButton>
        </section>
      </main>
    );
  }

  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const deliv = DELIVERY_OPTS.find((d) => d.id === delivery);
  const shipping = subtotal >= 1500 && delivery === "standard" ? 0 : deliv.price;
  const total = subtotal + shipping;

  const need = (obj, keys) => {
    const e = {};
    keys.forEach((k) => { if (!String(obj[k] || "").trim()) e[k] = "Required"; });
    return e;
  };
  const submitContact = () => {
    const e = need(contact, ["email", "phone"]);
    if (contact.email && !contact.email.includes("@")) e.email = "Enter a valid email";
    setErrors(e); if (!Object.keys(e).length) setStep(2);
  };
  const submitShip = () => {
    const e = need(ship, ["first", "last", "addr", "city", "code", "province"]);
    setErrors(e); if (!Object.keys(e).length) setStep(3);
  };
  const submitPay = () => {
    const e = need(pay, ["name", "card", "exp", "cvv"]);
    if (pay.card && pay.card.replace(/\s/g, "").length < 12) e.card = "Enter a valid card number";
    setErrors(e);
    if (!Object.keys(e).length) {
      setPlacing(true);
      setTimeout(() => onPlace({ contact, ship, delivery: deliv, total, items }), 700);
    }
  };

  return (
    <main>
      <section style={{ padding: "40px 28px 12px", maxWidth: 1100, margin: "0 auto", display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 16, flexWrap: "wrap" }}>
        <div>
          <Kicker style={{ display: "block", marginBottom: 12 }}>Secure checkout</Kicker>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(36px, 5vw, 56px)", color: "var(--fg-heading)", margin: 0, lineHeight: 0.95 }}>Checkout</h1>
        </div>
        <button onClick={onShop} style={{ background: "transparent", border: 0, color: "var(--fg-muted)", cursor: "pointer", fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase" }}>← Continue shopping</button>
      </section>

      <section style={{ padding: "12px 28px 80px", maxWidth: 1100, margin: "0 auto" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 360px", gap: 48, alignItems: "start" }}>
          {/* Steps */}
          <div>
            {/* 1 — Contact */}
            <CheckoutStep n="1" title="Contact" active={step === 1} done={step > 1} onEdit={() => setStep(1)}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
                <CheckoutField label="Email" type="email" value={contact.email} onChange={(v) => setContact({ ...contact, email: v })} placeholder="you@email.com" error={errors.email} autoComplete="email" />
                <CheckoutField label="Phone" value={contact.phone} onChange={(v) => setContact({ ...contact, phone: v })} placeholder="+27 82 000 0000" error={errors.phone} autoComplete="tel" />
              </div>
              <div style={{ marginTop: 18 }}><SMButton variant="solid" onClick={submitContact} iconAfter="arrow_forward">Continue to shipping</SMButton></div>
            </CheckoutStep>

            {/* 2 — Shipping */}
            <CheckoutStep n="2" title="Shipping address" active={step === 2} done={step > 2} onEdit={() => setStep(2)}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
                <CheckoutField half label="First name" value={ship.first} onChange={(v) => setShip({ ...ship, first: v })} placeholder="First" error={errors.first} autoComplete="given-name" />
                <CheckoutField half label="Last name" value={ship.last} onChange={(v) => setShip({ ...ship, last: v })} placeholder="Last" error={errors.last} autoComplete="family-name" />
                <CheckoutField label="Street address" value={ship.addr} onChange={(v) => setShip({ ...ship, addr: v })} placeholder="12 Fox Street, Maboneng" error={errors.addr} autoComplete="street-address" />
                <CheckoutField half label="City" value={ship.city} onChange={(v) => setShip({ ...ship, city: v })} placeholder="Johannesburg" error={errors.city} />
                <CheckoutField half label="Postal code" value={ship.code} onChange={(v) => setShip({ ...ship, code: v })} placeholder="2094" error={errors.code} autoComplete="postal-code" />
                <CheckoutField label="Province" value={ship.province} onChange={(v) => setShip({ ...ship, province: v })} placeholder="Gauteng" error={errors.province} />
              </div>

              <div style={{ marginTop: 24 }}>
                <Kicker style={{ display: "block", marginBottom: 12 }}>Delivery method</Kicker>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {DELIVERY_OPTS.map((d) => {
                    const on = delivery === d.id;
                    const free = d.id === "standard" && subtotal >= 1500;
                    return (
                      <button key={d.id} onClick={() => setDelivery(d.id)} style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 16px", borderRadius: "var(--radius-sm)", border: `1px solid ${on ? "var(--fg-heading)" : "var(--border-default)"}`, background: on ? "var(--bg-raised)" : "transparent", cursor: "pointer", textAlign: "left" }}>
                        <span style={{ width: 16, height: 16, borderRadius: "50%", border: `1px solid ${on ? "var(--fg-heading)" : "var(--border-strong)"}`, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{on && <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--primary)" }} />}</span>
                        <span style={{ flex: 1 }}>
                          <span style={{ display: "block", fontFamily: "var(--font-sans)", fontSize: 14, fontWeight: 600, color: "var(--fg-heading)" }}>{d.label}</span>
                          <Kicker style={{ fontSize: 10 }}>{d.note}</Kicker>
                        </span>
                        <span style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: "var(--fg-heading)" }}>{free || d.price === 0 ? "Free" : "R" + d.price}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ marginTop: 20 }}><SMButton variant="solid" onClick={submitShip} iconAfter="arrow_forward">Continue to payment</SMButton></div>
            </CheckoutStep>

            {/* 3 — Payment */}
            <CheckoutStep n="3" title="Payment" active={step === 3} done={false} onEdit={() => setStep(3)}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
                <SMIcon name="lock" size={14} color="var(--fg-muted)" />
                <Kicker style={{ fontSize: 10 }}>Encrypted · PayFast secure gateway</Kicker>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
                <CheckoutField label="Name on card" value={pay.name} onChange={(v) => setPay({ ...pay, name: v })} placeholder="As printed on card" error={errors.name} autoComplete="cc-name" />
                <CheckoutField label="Card number" value={pay.card} onChange={(v) => setPay({ ...pay, card: v })} placeholder="0000 0000 0000 0000" error={errors.card} autoComplete="cc-number" />
                <CheckoutField half label="Expiry" value={pay.exp} onChange={(v) => setPay({ ...pay, exp: v })} placeholder="MM / YY" error={errors.exp} autoComplete="cc-exp" />
                <CheckoutField half label="CVV" value={pay.cvv} onChange={(v) => setPay({ ...pay, cvv: v })} placeholder="123" error={errors.cvv} autoComplete="cc-csc" />
              </div>
              <div style={{ marginTop: 20 }}>
                <SMButton variant="solid" full size="lg" onClick={submitPay} disabled={placing} iconAfter={placing ? undefined : "lock"}>
                  {placing ? "Placing order…" : `Pay R${total.toLocaleString("en-ZA")}`}
                </SMButton>
              </div>
            </CheckoutStep>
          </div>

          {/* Order summary */}
          <aside style={{ position: "sticky", top: 88, padding: "22px 22px", border: "1px solid var(--border-default)", borderRadius: "var(--radius-md)" }}>
            <Kicker style={{ display: "block", marginBottom: 16 }}>Order — {items.length} item{items.length > 1 ? "s" : ""}</Kicker>
            <div style={{ display: "flex", flexDirection: "column", gap: 14, marginBottom: 18, maxHeight: 260, overflow: "auto" }}>
              {items.map((it, i) => (
                <div key={i} style={{ display: "flex", gap: 12 }}>
                  <div style={{ position: "relative", width: 52, aspectRatio: "3/4", borderRadius: "var(--radius-sm)", overflow: "hidden", background: "var(--bg-raised)", flexShrink: 0 }}>
                    <img src={it.image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    <span style={{ position: "absolute", top: -6, right: -6, minWidth: 18, height: 18, padding: "0 5px", borderRadius: 9, background: "var(--fg-heading)", color: "var(--bg-page)", fontFamily: "var(--font-mono)", fontSize: 10, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{it.qty}</span>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: "var(--font-sans)", fontSize: 13, fontWeight: 600, color: "var(--fg-heading)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.name}</div>
                    <Kicker style={{ fontSize: 9 }}>Size {it.size}</Kicker>
                  </div>
                  <Price amount={it.price * it.qty} size={12} />
                </div>
              ))}
            </div>
            <div style={{ borderTop: "1px solid var(--border-default)", paddingTop: 14 }}>
              {[["Subtotal", subtotal], ["Shipping", shipping]].map(([k, v]) => (
                <div key={k} style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
                  <span style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--fg-body)" }}>{k}</span>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: "var(--fg-heading)" }}>{v === 0 ? "Free" : "R" + v.toLocaleString("en-ZA")}</span>
                </div>
              ))}
              <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 12, borderTop: "1px solid var(--border-default)" }}>
                <span style={{ fontFamily: "var(--font-sans)", fontSize: 15, fontWeight: 700, color: "var(--fg-heading)" }}>Total</span>
                <Price amount={total} size={18} />
              </div>
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
};

Object.assign(window, { CheckoutPage, DELIVERY_OPTS });
