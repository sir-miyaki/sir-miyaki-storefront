// Kgosi — Home manifesto band. Ported verbatim from
// designs/components/storefront.jsx (Manifesto). Semantic tokens only.

import type { ReactNode } from "react";
import { Kicker } from "@/components/ui";

export function Manifesto({
  kicker = "Manifesto — №001",
  children,
}: { kicker?: ReactNode; children?: ReactNode } = {}) {
  return (
    <section
      style={{
        padding: "80px var(--gutter)",
        borderTop: "1px solid var(--border-default)",
        borderBottom: "1px solid var(--border-default)",
      }}
    >
      <div style={{ maxWidth: 820, margin: "0 auto", textAlign: "center" }}>
        <Kicker style={{ display: "block", marginBottom: 24 }}>{kicker}</Kicker>
        <p
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "clamp(26px, 4vw, 40px)",
            color: "var(--fg-heading)",
            lineHeight: 1.25,
            margin: 0,
          }}
        >
          {children ?? (
            <>
              We make few things, slowly. Each piece is a discipline — cut to a line, dyed to a
              shadow, numbered and released once. The rest is silence.
            </>
          )}
        </p>
      </div>
    </section>
  );
}

export default Manifesto;
