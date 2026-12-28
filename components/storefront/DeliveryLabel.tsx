// The Delivery row's label in the bag and at checkout. With free delivery
// set, the rule sits under it (GR-cart-free, approved 28 Dec): "Delivery",
// then "Free on orders of R1,500 or more" in 12px muted text.
export function DeliveryLabel({ label, rule }: { label: string; rule?: string }) {
  const name = <span style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--fg-body)" }}>{label}</span>;
  if (!rule) return name;
  return (
    <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      {name}
      <span style={{ fontFamily: "var(--font-sans)", fontSize: 12, color: "var(--fg-muted)" }}>{rule}</span>
    </span>
  );
}
