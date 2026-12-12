// Sir Miyaki — About / brand story, route /about (spec 0022). Verbatim port of
// AboutPage from designs/components/content.jsx: a full-bleed opener, the
// manifesto, three pillars, and a shop CTA (the prototype `onShop` becomes a
// next/link to the collection). Server component; semantic tokens only;
// mobile-first (pillars stack at base, 3-up at 720px).
import type { Metadata } from "next";
import Link from "next/link";
import { Kicker, SMButton, SMIcon } from "@/components/ui";
import { brandTitle, getBrand } from "@/lib/brand";

export const metadata: Metadata = {
  title: brandTitle("About"),
  description:
    `${getBrand().name} began with a refusal — to chase the calendar, to follow the hype, to make more than we could stand behind. Made in Johannesburg.`,
};

const MANIFESTO = [
  "Every piece is cut to a line, dyed to a shadow, numbered and released once. When a drop sells through it is archived, never restocked. What's left is a small, honest record of the work.",
  "We cut, dye and finish in Johannesburg, working with a single mill and a team we know by name. Heavyweight cottons, technical nylons, tonal embroidery — built to outlast the season that made them.",
];

const PILLARS: [string, string, string][] = [
  ["inventory_2", "Numbered runs", "80–120 pieces per chapter. Sold through, then archived."],
  ["location_on", "Made in Joburg", "Cut, dyed and finished locally, end to end."],
  ["bolt", "Built to last", "480gsm cottons and technical fabrics, made to outlive the hype."],
];

export default function AboutPage() {
  return (
    <main>
      {/* Full-bleed opener */}
      <section
        style={{
          position: "relative",
          height: 460,
          overflow: "hidden",
          display: "flex",
          alignItems: "flex-end",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1500&q=80"
          alt=""
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: 0.6,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(to top, var(--bg-page) 4%, transparent 60%)",
          }}
        />
        <div style={{ position: "relative", padding: "0 var(--gutter) 44px" }}>
          <Kicker style={{ display: "block", marginBottom: 14 }}>
            Est. 2026 · Johannesburg
          </Kicker>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(44px, 7vw, 88px)",
              color: "var(--fg-heading)",
              margin: 0,
              lineHeight: 0.92,
            }}
          >
            We make few
            <br />
            things, slowly.
          </h1>
        </div>
      </section>

      <section style={{ padding: "64px var(--gutter)", maxWidth: 720, margin: "0 auto" }}>
        <p
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 26,
            color: "var(--fg-heading)",
            lineHeight: 1.4,
            margin: "0 0 28px",
          }}
        >
          {getBrand().name} began with a refusal — to chase the calendar, to follow the hype, to
          make more than we could stand behind.
        </p>
        {MANIFESTO.map((p, i) => (
          <p
            key={i}
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 16,
              color: "var(--fg-body)",
              lineHeight: 1.8,
              margin: "0 0 24px",
            }}
          >
            {p}
          </p>
        ))}
      </section>

      {/* Pillars */}
      <section
        className="sm-about-pillars-wrap"
        style={{ padding: "0 var(--gutter) 64px", maxWidth: 1100, margin: "0 auto" }}
      >
        <div className="sm-about-pillars">
          {PILLARS.map(([ic, t, b]) => (
            <div
              key={t}
              style={{
                padding: "24px 22px",
                border: "1px solid var(--border-default)",
                borderRadius: "var(--radius-md)",
              }}
            >
              <SMIcon name={ic} size={24} color="var(--primary)" />
              <h3
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 22,
                  color: "var(--fg-heading)",
                  margin: "14px 0 8px",
                }}
              >
                {t}
              </h3>
              <p
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: 13,
                  color: "var(--fg-body)",
                  lineHeight: 1.6,
                  margin: 0,
                }}
              >
                {b}
              </p>
            </div>
          ))}
        </div>
        <div style={{ textAlign: "center", marginTop: 48 }}>
          <Link href="/shop" style={{ textDecoration: "none" }}>
            <SMButton variant="solid" size="lg" iconAfter="arrow_forward">
              Shop the collection
            </SMButton>
          </Link>
        </div>
      </section>

      {/* Mobile-first: pillars stack at base, 3-up from 720px (prototype's desktop grid). */}
      <style>{`
        .sm-about-pillars {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 24px;
        }
        @media (min-width: 720px) {
          .sm-about-pillars { grid-template-columns: repeat(3, 1fr); }
        }
      `}</style>
    </main>
  );
}
