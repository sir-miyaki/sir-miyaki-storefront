// Sir Miyaki — Lookbook, route /lookbook (spec 0021).
// Verbatim port of LookbookPage from designs/components/lookbook.jsx: a
// full-bleed "Shadow Cell" opener, an editorial masonry of look tiles (from
// SM_LOOKS, honouring the tall/wide/reg spans), then a credits block + a
// "Shop the looks" CTA. Each tile doubles as the prototype's "Shop this look"
// link into the shop (LookTile → /shop).
//
// Responsive (README §Lookbook): the masonry is a single column at the ~360px
// base, becomes the 2-up editorial grid with tall/wide spans from 460px up.
// Page padding eases out at 720px. Opener stays full-bleed at every width.

import type { Metadata } from "next";
import { SM_LOOKS } from "@/lib/sm-api";
import { Kicker } from "@/components/ui";
import { LookTile } from "./LookTile";
import { ShopLooksCta } from "./ShopLooksCta";
import { getBrand } from "@/lib/brand";

export const metadata: Metadata = {
  title: `Lookbook — Chapter 02 · ${getBrand().name}`,
  description:
    "Shadow Cell, shot over one morning in Maboneng, Johannesburg. Twelve looks, 120 pieces, one colour.",
};

const SHOP_HREF = "/shop";

export default function LookbookPage() {
  return (
    <main>
      {/* Full-bleed opener */}
      <section className="sm-lb-opener">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="https://images.unsplash.com/photo-1483985988355-763728e1935b?w=1500&q=80"
          alt=""
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: 0.7,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(to top, var(--bg-page) 4%, transparent 55%)",
          }}
        />
        <div className="sm-lb-opener-copy">
          <Kicker style={{ display: "block", marginBottom: 16 }}>Lookbook — Chapter 02</Kicker>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(48px, 8vw, 104px)",
              color: "var(--fg-heading)",
              margin: 0,
              lineHeight: 0.9,
            }}
          >
            Shadow Cell
          </h1>
          <p
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 15,
              color: "var(--fg-body)",
              maxWidth: 460,
              lineHeight: 1.6,
              margin: "20px 0 0",
            }}
          >
            Shot over one morning in Maboneng, Johannesburg. Twelve looks, 120 pieces, one colour.
          </p>
        </div>
      </section>

      {/* Editorial masonry */}
      <section className="sm-lb-grid-wrap">
        <div className="sm-lb-grid">
          {SM_LOOKS.map((look) => (
            <LookTile key={look.id} look={look} href={SHOP_HREF} />
          ))}
        </div>
      </section>

      {/* Credits + CTA */}
      <section
        style={{
          padding: "40px var(--gutter) 80px",
          borderTop: "1px solid var(--border-default)",
          textAlign: "center",
        }}
      >
        <Kicker style={{ display: "block", marginBottom: 18 }}>Credits</Kicker>
        <p
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: 13,
            color: "var(--fg-body)",
            lineHeight: 1.9,
            margin: "0 auto 28px",
            maxWidth: 520,
          }}
        >
          Photography — K. Mokoena · Styling — Studio · Location — Maboneng Precinct, JHB ·<br />
          Models — Themba, Naledi, Sipho · Production — {getBrand().name}
        </p>
        <ShopLooksCta href={SHOP_HREF} />
      </section>

      {/* Mobile-first responsive layer — base ~360px single column; 2-up masonry
          with tall/wide spans from 460px (per README §Lookbook). */}
      <style>{`
        .sm-lb-opener {
          position: relative;
          height: 420px;
          overflow: hidden;
          display: flex;
          align-items: flex-end;
        }
        .sm-lb-opener-copy {
          position: relative;
          padding: 0 16px 40px;
        }
        .sm-lb-grid-wrap {
          padding: 40px 16px 32px;
        }
        .sm-lb-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          grid-auto-rows: 220px;
          gap: 16px;
        }
        @media (min-width: 460px) {
          .sm-lb-opener { height: 480px; }
          .sm-lb-opener-copy { padding: 0 24px 44px; }
          .sm-lb-grid-wrap { padding: 48px 24px 32px; }
          .sm-lb-grid {
            grid-template-columns: repeat(2, 1fr);
            grid-auto-rows: 240px;
            gap: 18px;
          }
          .sm-lb-grid [data-span="tall"] { grid-row: span 2; }
          .sm-lb-grid [data-span="wide"] { grid-column: span 2; }
        }
        @media (min-width: 720px) {
          .sm-lb-opener { height: 520px; }
          .sm-lb-opener-copy { padding: 0 28px 48px; }
          .sm-lb-grid-wrap { padding: 56px 28px 32px; }
          .sm-lb-grid {
            grid-auto-rows: 260px;
            gap: 20px;
          }
        }
      `}</style>
    </main>
  );
}
