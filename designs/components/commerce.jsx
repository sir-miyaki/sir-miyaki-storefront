// Sir Miyaki — commerce atoms & molecules.
// Dark cinematic editorial streetwear. Consumes ONLY semantic --ds tokens,
// so the whole kit retones if you swap [data-theme]. Exported on window.

const SMcx = (...xs) => xs.filter(Boolean).join(" ");

/* ── Icon (Material Symbols) ──────────────────────────────────────────── */
const SMIcon = ({ name, size = 20, color = "currentColor", fill = false, style = {} }) => (
  <span className="material-symbols-outlined" style={{
    fontSize: size, color, lineHeight: 1, verticalAlign: "middle",
    fontVariationSettings: fill ? "'FILL' 1" : "'FILL' 0", ...style,
  }}>{name}</span>
);

/* ── ZAR price, mono numerals, optional strikethrough sale ────────────── */
const Price = ({ amount, compareAt, size = 14, muted = false }) => {
  const fmt = (n) => "R" + n.toLocaleString("en-ZA", { minimumFractionDigits: 0 });
  return (
    <span style={{ display: "inline-flex", alignItems: "baseline", gap: 8, fontFamily: "var(--font-mono)" }}>
      <span style={{ fontSize: size, color: muted ? "var(--fg-muted)" : "var(--fg-heading)", fontWeight: 500, letterSpacing: "-0.01em" }}>
        {fmt(amount)}
      </span>
      {compareAt && compareAt > amount && (
        <span style={{ fontSize: size - 2, color: "var(--fg-muted)", textDecoration: "line-through", opacity: 0.7 }}>
          {fmt(compareAt)}
        </span>
      )}
    </span>
  );
};

/* ── Button — editorial, square, voltage variants ────────────────────── */
const SMButton = ({ children, variant = "solid", size = "md", icon, iconAfter, full = false, disabled = false, onClick, style = {} }) => {
  const base = {
    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
    fontFamily: "var(--font-sans)", fontWeight: 700,
    textTransform: "uppercase", letterSpacing: "0.04em",
    border: "1px solid transparent", borderRadius: "var(--radius-md)",
    cursor: disabled ? "not-allowed" : "pointer",
    transition: "all 220ms cubic-bezier(0.4,0,0.2,1)",
    width: full ? "100%" : undefined,
    height: size === "lg" ? 52 : size === "sm" ? 36 : 44,
    padding: size === "lg" ? "0 28px" : size === "sm" ? "0 14px" : "0 22px",
    fontSize: size === "lg" ? 13 : size === "sm" ? 11 : 12,
    opacity: disabled ? 0.4 : 1,
  };
  const variants = {
    solid:   { background: "var(--fg-heading)", color: "var(--bg-page)", borderColor: "var(--fg-heading)" },
    voltage: { background: "var(--primary)", color: "var(--fg-on-primary)", borderColor: "var(--primary)" },
    outline: { background: "transparent", color: "var(--fg-heading)", borderColor: "var(--border-strong)" },
    ghost:   { background: "transparent", color: "var(--fg-body)" },
  };
  const [hover, setHover] = React.useState(false);
  const hoverStyle = !disabled && hover ? {
    solid:   { background: "transparent", color: "var(--fg-heading)" },
    voltage: { background: "var(--primary-hover)", borderColor: "var(--primary-hover)" },
    outline: { borderColor: "var(--fg-heading)", background: "var(--bg-raised)" },
    ghost:   { color: "var(--fg-heading)" },
  }[variant] : {};
  return (
    <button
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onClick={disabled ? undefined : onClick}
      style={{ ...base, ...variants[variant], ...hoverStyle, ...style }}
    >
      {icon && <SMIcon name={icon} size={16} />}
      {children}
      {iconAfter && <SMIcon name={iconAfter} size={16} />}
    </button>
  );
};

/* ── Eyebrow / mono label ────────────────────────────────────────────── */
const Kicker = ({ children, color = "var(--fg-muted)", style = {} }) => (
  <span style={{
    fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 500,
    letterSpacing: "0.18em", textTransform: "uppercase", color, ...style,
  }}>{children}</span>
);

/* ── Drop countdown — server-time-driven, mono digits ─────────────────── */
const DropCountdown = ({ target, label = "Drop 002 — Shadow Cell", compact = false }) => {
  const [now, setNow] = React.useState(Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const diff = Math.max(0, target - now);
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  const live = diff === 0;
  const pad = (n) => String(n).padStart(2, "0");
  const Unit = ({ v, u }) => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
      <span style={{ fontFamily: "var(--font-mono)", fontSize: compact ? 22 : 40, fontWeight: 500, color: "var(--fg-heading)", lineHeight: 1, letterSpacing: "-0.02em", fontVariantNumeric: "tabular-nums" }}>{pad(v)}</span>
      <span style={{ fontFamily: "var(--font-mono)", fontSize: 9, letterSpacing: "0.2em", color: "var(--fg-muted)", textTransform: "uppercase" }}>{u}</span>
    </div>
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: compact ? 8 : 14, alignItems: "flex-start" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ width: 7, height: 7, borderRadius: "50%", background: live ? "var(--primary)" : "var(--fg-muted)", boxShadow: live ? "0 0 0 3px rgba(183,28,28,0.25)" : "none" }} />
        <Kicker color={live ? "var(--primary)" : "var(--fg-muted)"}>{live ? "Live now" : label}</Kicker>
      </div>
      {!live ? (
        <div style={{ display: "flex", gap: compact ? 14 : 22, alignItems: "flex-start" }}>
          <Unit v={d} u="Days" /><Sep compact={compact} /><Unit v={h} u="Hrs" /><Sep compact={compact} /><Unit v={m} u="Min" /><Sep compact={compact} /><Unit v={s} u="Sec" />
        </div>
      ) : (
        <div style={{ fontFamily: "var(--font-display)", fontSize: compact ? 28 : 44, color: "var(--fg-heading)", lineHeight: 1 }}>Available now</div>
      )}
    </div>
  );
};
const Sep = ({ compact }) => (
  <span style={{ fontFamily: "var(--font-mono)", fontSize: compact ? 22 : 40, color: "var(--fg-muted)", lineHeight: 1, opacity: 0.4 }}>:</span>
);

/* ── Size selector with per-size stock state ──────────────────────────── */
const SizeSelector = ({ sizes, value, onChange }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <Kicker>Select size</Kicker>
      <a href="#" onClick={(e) => e.preventDefault()} style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--fg-muted)", textDecoration: "underline", textUnderlineOffset: 3 }}>Size guide</a>
    </div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {sizes.map((s) => {
        const soldOut = s.stock === 0;
        const low = s.stock > 0 && s.stock <= 3;
        const active = value === s.label;
        return (
          <button key={s.label} disabled={soldOut} onClick={() => onChange(s.label)}
            style={{
              position: "relative", minWidth: 52, height: 48, padding: "0 14px",
              fontFamily: "var(--font-mono)", fontSize: 13, fontWeight: 500,
              background: active ? "var(--fg-heading)" : "transparent",
              color: soldOut ? "var(--fg-muted)" : active ? "var(--bg-page)" : "var(--fg-heading)",
              border: `1px solid ${active ? "var(--fg-heading)" : "var(--border-strong)"}`,
              borderRadius: "var(--radius-sm)",
              cursor: soldOut ? "not-allowed" : "pointer",
              transition: "all 150ms",
              overflow: "hidden",
            }}>
            {s.label}
            {soldOut && (
              <span style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
                <svg width="100%" height="100%" style={{ position: "absolute", inset: 0 }} preserveAspectRatio="none">
                  <line x1="0" y1="100%" x2="100%" y2="0" stroke="var(--border-strong)" strokeWidth="1" />
                </svg>
              </span>
            )}
            {low && !active && (
              <span style={{ position: "absolute", top: 3, right: 4, width: 5, height: 5, borderRadius: "50%", background: "var(--primary)" }} />
            )}
          </button>
        );
      })}
    </div>
    {value && sizes.find((s) => s.label === value)?.stock <= 3 && sizes.find((s) => s.label === value)?.stock > 0 && (
      <Kicker color="var(--primary)">Only {sizes.find((s) => s.label === value).stock} left in {value}</Kicker>
    )}
  </div>
);

/* ── Quantity stepper ─────────────────────────────────────────────────── */
const QuantityStepper = ({ value, onChange, min = 1, max = 9 }) => (
  <div style={{ display: "inline-flex", alignItems: "center", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", height: 44 }}>
    {[["remove", -1], ["add", 1]].map(([icon, delta], i) => (
      <React.Fragment key={icon}>
        {i === 1 && <span style={{ fontFamily: "var(--font-mono)", fontSize: 14, color: "var(--fg-heading)", width: 36, textAlign: "center", fontVariantNumeric: "tabular-nums" }}>{value}</span>}
        <button onClick={() => onChange(Math.min(max, Math.max(min, value + delta)))}
          style={{ width: 40, height: "100%", background: "transparent", border: 0, color: "var(--fg-body)", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
          <SMIcon name={icon} size={16} />
        </button>
        {i === 0 && null}
      </React.Fragment>
    ))}
  </div>
);

/* ── AddToCart — drop-aware (teaser / notify / live / sold-out) ───────── */
const AddToCart = ({ phase = "live", onAdd, onNotify, disabled }) => {
  if (phase === "teaser")  return <SMButton variant="outline" full size="lg" icon="lock">Locked — drops soon</SMButton>;
  if (phase === "notify")  return <SMButton variant="voltage" full size="lg" icon="notifications" onClick={onNotify}>Notify me</SMButton>;
  if (phase === "soldout") return <SMButton variant="outline" full size="lg" disabled>Sold out</SMButton>;
  return <SMButton variant="solid" full size="lg" icon="shopping_bag" onClick={onAdd} disabled={disabled}>{disabled ? "Select a size" : "Add to bag"}</SMButton>;
};

/* ── Stock / status tag ──────────────────────────────────────────────── */
const Tag = ({ children, tone = "default" }) => {
  const tones = {
    default: { bg: "transparent", fg: "var(--fg-body)", bd: "var(--border-strong)" },
    voltage: { bg: "var(--primary)", fg: "var(--fg-on-primary)", bd: "var(--primary)" },
    soft:    { bg: "var(--bg-raised)", fg: "var(--fg-body)", bd: "transparent" },
    live:    { bg: "transparent", fg: "var(--primary)", bd: "var(--primary)" },
  };
  const t = tones[tone];
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 5,
      fontFamily: "var(--font-mono)", fontSize: 10, fontWeight: 500,
      letterSpacing: "0.12em", textTransform: "uppercase",
      padding: "4px 8px", borderRadius: "var(--radius-sm)",
      background: t.bg, color: t.fg, border: `1px solid ${t.bd}`,
    }}>{children}</span>
  );
};

/* ── ProductCard — image hover swap, mono price, stock tag ────────────── */
const ProductCard = ({ product, onOpen }) => {
  const [hover, setHover] = React.useState(false);
  const soldOut = product.soldOut;
  return (
    <a href="#" onClick={(e) => { e.preventDefault(); onOpen?.(product); }}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      style={{ display: "flex", flexDirection: "column", gap: 14, textDecoration: "none", cursor: "pointer" }}>
      <div style={{ position: "relative", aspectRatio: "3 / 4", overflow: "hidden", background: "var(--bg-raised)", borderRadius: "var(--radius-md)" }}>
        <img src={hover && product.hoverImage ? product.hoverImage : product.image} alt={product.name}
          style={{ width: "100%", height: "100%", objectFit: "cover", transition: "transform 600ms cubic-bezier(0.4,0,0.2,1), opacity 400ms", transform: hover ? "scale(1.04)" : "scale(1)", filter: soldOut ? "grayscale(1) brightness(0.7)" : "none" }} />
        <div style={{ position: "absolute", top: 12, left: 12, display: "flex", gap: 6 }}>
          {product.tag && <Tag tone={product.tagTone || "voltage"}>{product.tag}</Tag>}
          {soldOut && <Tag tone="soft">Sold out</Tag>}
        </div>
        {product.lowStock && !soldOut && (
          <div style={{ position: "absolute", bottom: 12, left: 12 }}><Tag tone="live">Only {product.lowStock} left</Tag></div>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
          <span style={{ fontFamily: "var(--font-sans)", fontSize: 13, fontWeight: 600, color: "var(--fg-heading)", letterSpacing: "0.01em" }}>{product.name}</span>
          <Price amount={product.price} compareAt={product.compareAt} size={13} />
        </div>
        <Kicker style={{ fontSize: 10 }}>{product.collection}</Kicker>
      </div>
    </a>
  );
};

/* ── FilterChips — the canonical, reusable filter control ──────────────
   Used anywhere a "pick one category" row is needed (product grids, journal,
   drops, etc). Data-driven: pass `options` from a data source, not hardcoded.
   options: [{ value, label, count? }] · value: active value · onChange(value)
   --------------------------------------------------------------------------- */
const FilterChips = ({ options, value, onChange, size = "md" }) => (
  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }} role="tablist">
    {options.map((opt) => {
      const o = typeof opt === "string" ? { value: opt, label: opt } : opt;
      const on = o.value === value;
      return (
        <button key={o.value} role="tab" aria-selected={on} onClick={() => onChange(o.value)}
          style={{
            fontFamily: "var(--font-mono)", fontSize: size === "sm" ? 10 : 11,
            letterSpacing: "0.08em", textTransform: "uppercase",
            padding: size === "sm" ? "6px 12px" : "8px 14px",
            borderRadius: "var(--radius-sm)",
            background: on ? "var(--fg-heading)" : "transparent",
            color: on ? "var(--bg-page)" : "var(--fg-muted)",
            border: `1px solid ${on ? "var(--fg-heading)" : "var(--border-strong)"}`,
            cursor: "pointer", transition: "all 150ms", whiteSpace: "nowrap",
          }}>
          {o.label}{typeof o.count === "number" ? ` (${o.count})` : ""}
        </button>
      );
    })}
  </div>
);

Object.assign(window, { SMcx, SMIcon, Price, SMButton, Kicker, DropCountdown, SizeSelector, QuantityStepper, AddToCart, Tag, ProductCard, FilterChips });
