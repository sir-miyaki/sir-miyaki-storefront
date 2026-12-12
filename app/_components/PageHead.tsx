// Sir Miyaki — shared page masthead for the utility/legal surfaces (spec 0022).
// Ported faithfully from the `PageHead` usage in designs/components/content.jsx
// & legal.jsx: a mono kicker, a serif display title, and an optional body sub.
// Server component — pure presentation, semantic tokens only, mobile-first.
import type { ReactNode } from "react";
import { Kicker } from "@/components/ui";

export interface PageHeadProps {
  kicker: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
}

export function PageHead({ kicker, title, sub }: PageHeadProps) {
  return (
    <section
      style={{
        padding: "56px var(--gutter) 32px",
        borderBottom: "1px solid var(--border-default)",
        maxWidth: 1100,
        margin: "0 auto",
      }}
    >
      <Kicker style={{ display: "block", marginBottom: 14 }}>{kicker}</Kicker>
      <h1
        style={{
          fontFamily: "var(--font-display)",
          fontSize: "clamp(40px, 6vw, 72px)",
          color: "var(--fg-heading)",
          margin: 0,
          lineHeight: 0.95,
        }}
      >
        {title}
      </h1>
      {sub ? (
        <p
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: 15,
            color: "var(--fg-body)",
            lineHeight: 1.7,
            maxWidth: 480,
            margin: "16px 0 0",
          }}
        >
          {sub}
        </p>
      ) : null}
    </section>
  );
}

export default PageHead;
