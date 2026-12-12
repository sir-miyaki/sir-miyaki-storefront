// Sir Miyaki — eyebrow / mono label. Ported from designs/components/commerce.jsx.
import type { CSSProperties, ReactNode } from "react";

export interface KickerProps {
  children: ReactNode;
  color?: string;
  style?: CSSProperties;
}

export function Kicker({ children, color = "var(--fg-muted)", style = {} }: KickerProps) {
  return (
    <span
      style={{
        fontFamily: "var(--font-mono)",
        fontSize: 11,
        fontWeight: 500,
        letterSpacing: "0.18em",
        textTransform: "uppercase",
        color,
        ...style,
      }}
    >
      {children}
    </span>
  );
}

export default Kicker;
