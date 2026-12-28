// The free delivery line under Shipping (cart) and Delivery (checkout).
/** "Free delivery · On orders of R1,500 or more", worded as Settings >
 *  Delivery's "What shoppers see at checkout" (OS-delivery). */
export function FreeDeliveryRow({ line, gap }: { line: string; gap: number }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 16, marginBottom: gap }}>
      <span style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--fg-body)" }}>Free delivery</span>
      <span style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--fg-heading)", textAlign: "right" }}>{line}</span>
    </div>
  );
}
