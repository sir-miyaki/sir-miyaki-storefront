// Sir Miyaki — Product detail page + Cart drawer.

/* ── Product gallery (thumbnails + main) ──────────────────────────────── */
const ProductGallery = ({ images, soldOut }) => {
  const [active, setActive] = React.useState(0);
  return (
    <div style={{ display: "flex", gap: 14 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {images.map((img, i) => (
          <button key={i} onClick={() => setActive(i)}
            style={{ width: 64, aspectRatio: "3/4", padding: 0, border: `1px solid ${i === active ? "var(--fg-heading)" : "var(--border-default)"}`, borderRadius: "var(--radius-sm)", overflow: "hidden", cursor: "pointer", background: "var(--bg-raised)", opacity: i === active ? 1 : 0.55, transition: "150ms" }}>
            <img src={img} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </button>
        ))}
      </div>
      <div style={{ flex: 1, aspectRatio: "3/4", overflow: "hidden", borderRadius: "var(--radius-md)", background: "var(--bg-raised)", position: "relative" }}>
        <img src={images[active]} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", filter: soldOut ? "grayscale(0.6)" : "none" }} />
      </div>
    </div>
  );
};

/* ── Accordion row (expand/collapse) ──────────────────────────────────── */
const AccordionRow = ({ h, b, defaultOpen = false }) => {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <div style={{ padding: "16px 0", borderBottom: "1px solid var(--border-default)" }}>
      <button onClick={() => setOpen((o) => !o)} style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", background: "transparent", border: 0, padding: 0, cursor: "pointer" }}>
        <Kicker color="var(--fg-heading)">{h}</Kicker>
        <SMIcon name={open ? "remove" : "add"} size={16} color="var(--fg-muted)" />
      </button>
      {open && <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--fg-muted)", lineHeight: 1.6 }}>{b}</p>}
    </div>
  );
};

/* ── Product detail page ──────────────────────────────────────────────── */
const ProductDetail = ({ product, onBack, onAdd }) => {
  const [size, setSize] = React.useState(null);
  const [qty, setQty] = React.useState(1);
  const images = [product.image, product.hoverImage, "https://images.unsplash.com/photo-1542272604-787c3835535d?w=700&q=80"].filter(Boolean);
  const phase = product.soldOut ? "soldout" : "live";

  return (
    <div style={{ padding: "24px 28px 80px" }}>
      <button onClick={onBack} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "transparent", border: 0, color: "var(--fg-muted)", cursor: "pointer", fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 24 }}>
        <SMIcon name="arrow_back" size={14} /> Back to shop
      </button>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.1fr) minmax(0,0.9fr)", gap: 56, alignItems: "start" }}>
        <ProductGallery images={images} soldOut={product.soldOut} />

        <div style={{ display: "flex", flexDirection: "column", gap: 28, position: "sticky", top: 88 }}>
          <div>
            <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
              {product.tag && <Tag tone="voltage">{product.tag}</Tag>}
              <Tag tone="soft">{product.collection}</Tag>
            </div>
            <h1 style={{ fontFamily: "var(--font-display)", fontSize: 48, color: "var(--fg-heading)", margin: "0 0 14px", lineHeight: 1 }}>{product.name}</h1>
            <Price amount={product.price} compareAt={product.compareAt} size={18} />
          </div>

          <p style={{ fontFamily: "var(--font-sans)", fontSize: 14, color: "var(--fg-body)", lineHeight: 1.7, margin: 0 }}>
            Heavyweight 480gsm loopback cotton, garment-dyed to a deep shadow. Boxy cut with a dropped shoulder, ribbed cuffs, and a single tonal embroidery at the nape. Numbered 1 of 120.
          </p>

          <SizeSelector sizes={SM_SIZES} value={size} onChange={setSize} />

          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <QuantityStepper value={qty} onChange={setQty} />
            <div style={{ flex: 1 }}>
              <AddToCart phase={phase} disabled={!size} onAdd={() => onAdd?.({ ...product, size, qty })} onNotify={() => {}} />
            </div>
          </div>

          {/* Detail accordion */}
          <div style={{ borderTop: "1px solid var(--border-default)" }}>
            {[
              { h: "Materials & care", b: "480gsm organic cotton. Cold wash, dry flat, do not tumble." },
              { h: "Shipping", b: "Free over R1500. The Courier Guy, 2–4 working days nationwide." },
              { h: "Returns", b: "14-day returns on unworn pieces. Drops are final sale." },
            ].map((row, i) => (
              <AccordionRow key={row.h} h={row.h} b={row.b} defaultOpen={i === 0} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ── Cart drawer ──────────────────────────────────────────────────────── */
const CartDrawer = ({ open, items, onClose, onRemove, onQty, onCheckout, onViewCart }) => {
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const freeShip = subtotal >= 1500;
  return (
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,0.6)", backdropFilter: "blur(2px)", opacity: open ? 1 : 0, pointerEvents: open ? "auto" : "none", transition: "opacity 280ms" }} />
      <aside style={{ position: "fixed", top: 0, right: 0, bottom: 0, width: 420, maxWidth: "92vw", zIndex: 61, background: "var(--bg-surface)", borderLeft: "1px solid var(--border-default)", transform: open ? "translateX(0)" : "translateX(100%)", transition: "transform 360ms cubic-bezier(0.4,0,0.2,1)", display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 22px", borderBottom: "1px solid var(--border-default)" }}>
          <h3 style={{ fontFamily: "var(--font-display)", fontSize: 24, color: "var(--fg-heading)", margin: 0 }}>Your bag <span style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: "var(--fg-muted)" }}>({items.length})</span></h3>
          <button onClick={onClose} style={iconBtnSM}><SMIcon name="close" size={20} /></button>
        </div>

        {/* Free-ship progress */}
        <div style={{ padding: "14px 22px", borderBottom: "1px solid var(--border-default)" }}>
          <Kicker style={{ fontSize: 10, display: "block", marginBottom: 8 }}>
            {freeShip ? "You've unlocked free shipping" : `R${(1500 - subtotal).toLocaleString("en-ZA")} away from free shipping`}
          </Kicker>
          <div style={{ height: 3, background: "var(--border-default)", borderRadius: 9999, overflow: "hidden" }}>
            <div style={{ width: `${Math.min(100, (subtotal / 1500) * 100)}%`, height: "100%", background: "var(--primary)", transition: "width 300ms" }} />
          </div>
        </div>

        <div style={{ flex: 1, overflow: "auto", padding: "8px 22px" }}>
          {items.length === 0 ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", gap: 14, color: "var(--fg-muted)" }}>
              <SMIcon name="shopping_bag" size={40} color="var(--border-strong)" />
              <Kicker>Your bag is empty</Kicker>
            </div>
          ) : items.map((it, idx) => (
            <div key={idx} style={{ display: "flex", gap: 14, padding: "16px 0", borderBottom: "1px solid var(--border-default)" }}>
              <div style={{ width: 72, aspectRatio: "3/4", borderRadius: "var(--radius-sm)", overflow: "hidden", background: "var(--bg-raised)", flexShrink: 0 }}>
                <img src={it.image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              </div>
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontFamily: "var(--font-sans)", fontSize: 13, fontWeight: 600, color: "var(--fg-heading)" }}>{it.name}</span>
                  <button onClick={() => onRemove(idx)} style={{ background: "transparent", border: 0, color: "var(--fg-muted)", cursor: "pointer", padding: 0 }}><SMIcon name="close" size={15} /></button>
                </div>
                <Kicker style={{ fontSize: 10 }}>Size {it.size}</Kicker>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 2 }}>
                  <QuantityStepperMini value={it.qty} onChange={(v) => onQty(idx, v)} />
                  <Price amount={it.price * it.qty} size={13} />
                </div>
              </div>
            </div>
          ))}
        </div>

        {items.length > 0 && (
          <div style={{ padding: "20px 22px", borderTop: "1px solid var(--border-default)", display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <Kicker>Subtotal</Kicker>
              <Price amount={subtotal} size={18} />
            </div>
            <SMButton variant="solid" full size="lg" iconAfter="arrow_forward" onClick={onCheckout}>Checkout</SMButton>
            <button onClick={onViewCart} style={{ width: "100%", background: "transparent", border: 0, color: "var(--fg-muted)", cursor: "pointer", fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", padding: "4px 0" }}>View full bag</button>
            <Kicker style={{ fontSize: 9, textAlign: "center", color: "var(--fg-muted)" }}>Shipping & taxes calculated at checkout · Secure Shopify checkout</Kicker>
          </div>
        )}
      </aside>
    </>
  );
};

const QuantityStepperMini = ({ value, onChange }) => (
  <div style={{ display: "inline-flex", alignItems: "center", border: "1px solid var(--border-default)", borderRadius: "var(--radius-sm)", height: 30 }}>
    <button onClick={() => onChange(Math.max(1, value - 1))} style={{ width: 28, height: "100%", background: "transparent", border: 0, color: "var(--fg-body)", cursor: "pointer" }}><SMIcon name="remove" size={13} /></button>
    <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--fg-heading)", width: 24, textAlign: "center" }}>{value}</span>
    <button onClick={() => onChange(value + 1)} style={{ width: 28, height: "100%", background: "transparent", border: 0, color: "var(--fg-body)", cursor: "pointer" }}><SMIcon name="add" size={13} /></button>
  </div>
);

Object.assign(window, { ProductGallery, ProductDetail, CartDrawer });
