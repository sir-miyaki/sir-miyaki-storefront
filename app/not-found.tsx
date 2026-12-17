// Kgosi — global 404 (spec 0022). Verbatim port of NotFound from
// designs/components/legal.jsx. The prototype's `onShop` handler becomes a
// next/link to the collection. Triggered by notFound() (e.g. an unknown policy
// slug) and by any unmatched route. Server component; semantic tokens only.
import type { Metadata } from "next";
import Link from "next/link";
import { Kicker, SMButton } from "@/components/ui";
import { brandTitle } from "@/lib/brand";
import { STREETWEAR_DEMO_SLUG } from "@/lib/routes";

export const metadata: Metadata = {
  title: brandTitle("Page not found"),
};

export default function NotFound() {
  return (
    <main>
      <section style={{ padding: "120px var(--gutter)", textAlign: "center" }}>
        <div
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "clamp(80px, 16vw, 180px)",
            color: "var(--fg-heading)",
            lineHeight: 0.9,
            margin: 0,
          }}
        >
          404
        </div>
        <Kicker style={{ display: "block", margin: "16px 0 28px" }}>
          This page sold out, or never existed
        </Kicker>
        <Link href={`/${STREETWEAR_DEMO_SLUG}`} style={{ textDecoration: "none" }}>
          <SMButton variant="solid" size="lg" iconAfter="arrow_forward">
            Back to the collection
          </SMButton>
        </Link>
      </section>
    </main>
  );
}
