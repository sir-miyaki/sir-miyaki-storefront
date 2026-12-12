// Sir Miyaki — Home hero. Ported verbatim from designs/components/storefront.jsx
// (Hero). Full-bleed (min 600px), glass DropCountdown card ticking to the
// live/upcoming drop target. Semantic tokens only; copy verbatim.
"use client";

import { DropCountdown, Kicker, SMButton } from "@/components/ui";

export interface HeroProps {
  /** Target timestamp (ms epoch) for the glass countdown card. */
  dropTarget: number;
  /** Label for the countdown card (drop name). */
  dropLabel?: string;
  onShop?: () => void;
  grain?: number;
}

export function Hero({ dropTarget, dropLabel, onShop, grain = 0.18 }: HeroProps) {
  return (
    <section
      style={{
        position: "relative",
        minHeight: 600,
        display: "flex",
        alignItems: "flex-end",
        overflow: "hidden",
        background: "var(--ink-950)",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="https://images.unsplash.com/photo-1604644401890-0bd678c83788?w=1400&q=80"
        alt=""
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          opacity: 0.42,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(to top, var(--ink-950) 6%, transparent 60%), linear-gradient(to right, var(--ink-950) 0%, transparent 50%)",
        }}
      />
      {/* grain */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: grain,
          pointerEvents: "none",
          backgroundImage:
            "url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22120%22 height=%22120%22><filter id=%22n%22><feTurbulence type=%22fractalNoise%22 baseFrequency=%220.9%22 numOctaves=%222%22/><feColorMatrix type=%22saturate%22 values=%220%22/></filter><rect width=%22100%25%22 height=%22100%25%22 filter=%22url(%23n)%22 opacity=%220.5%22/></svg>')",
        }}
      />
      <div
        style={{
          position: "relative",
          padding: "0 var(--gutter) 56px",
          width: "100%",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: 32,
          flexWrap: "wrap",
        }}
      >
        <div style={{ maxWidth: 620 }}>
          <Kicker style={{ marginBottom: 18, display: "block" }}>
            Chapter 02 — The Shadow Cell
          </Kicker>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(48px, 8vw, 96px)",
              color: "var(--fg-heading)",
              lineHeight: 0.92,
              margin: 0,
              letterSpacing: "-0.01em",
            }}
          >
            Precision
            <br />
            worn as{" "}
            <span style={{ fontStyle: "italic", color: "var(--primary)" }}>armour</span>.
          </h1>
          <p
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 15,
              color: "var(--fg-body)",
              margin: "22px 0 28px",
              maxWidth: 440,
              lineHeight: 1.6,
            }}
          >
            A limited cut of 120 pieces. Cut, dyed and finished in Johannesburg. Once
            it&apos;s gone, it stays gone.
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <SMButton variant="solid" size="lg" iconAfter="arrow_forward" onClick={onShop}>
              Shop the drop
            </SMButton>
            <SMButton
              variant="outline"
              size="lg"
              onClick={() =>
                document.getElementById("runway")?.scrollIntoView({ behavior: "smooth" })
              }
            >
              Watch the film
            </SMButton>
          </div>
        </div>
        <div
          style={{
            background: "color-mix(in srgb, var(--bg-surface) 70%, transparent)",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-md)",
            padding: "20px 24px",
            backdropFilter: "blur(8px)",
          }}
        >
          <DropCountdown target={dropTarget} label={dropLabel} compact />
        </div>
      </div>
    </section>
  );
}

export default Hero;
