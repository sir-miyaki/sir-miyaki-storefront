// The centred panel of the original order confirmation (app/order/[id]
// OrderConfirmationView): a ring icon, a kicker, a display heading, a line of
// text, the buttons, then the order summary card.
import type { ReactNode } from "react";
import { Kicker, SMIcon } from "@/components/ui";

export function OrderPanel({
  icon,
  kicker,
  title,
  children,
  actions,
  summary,
}: {
  /** Material symbol in the ring, or null for no ring. */
  icon: string | null;
  kicker: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  summary?: ReactNode;
}) {
  return (
    <main>
      <section style={{ padding: "80px var(--gutter)", textAlign: "center", maxWidth: 560, margin: "0 auto" }}>
        {icon ? (
          <span
            style={{
              display: "inline-flex",
              width: 56,
              height: 56,
              borderRadius: "50%",
              border: "1px solid var(--primary)",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 24,
            }}
          >
            <SMIcon name={icon} size={26} color="var(--primary)" />
          </span>
        ) : null}
        <Kicker style={{ display: "block", marginBottom: 14 }}>{kicker}</Kicker>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "clamp(36px, 6.7vw, 48px)",
            color: "var(--fg-heading)",
            margin: "0 0 16px",
            lineHeight: 1,
          }}
        >
          {title}
        </h1>
        {children ? (
          <div style={{ fontFamily: "var(--font-sans)", fontSize: 15, color: "var(--fg-body)", lineHeight: 1.7, margin: "0 0 28px" }}>
            {children}
          </div>
        ) : null}
        {actions ? (
          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap", marginBottom: 40 }}>{actions}</div>
        ) : null}
        {summary}
      </section>
    </main>
  );
}
