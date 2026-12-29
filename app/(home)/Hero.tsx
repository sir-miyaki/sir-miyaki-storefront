// Kgosi — Home hero. Ported verbatim from designs/components/storefront.jsx
// (Hero). Full-bleed (min 600px), glass DropCountdown card ticking to the
// live/upcoming drop target. Semantic tokens only; copy verbatim.
"use client";

import type { ReactNode } from "react";
import { DropCountdown, Kicker, SMButton } from "@/components/ui";
import { HERO_SIZES, SHOP_HERO_IMAGE, unsplashSrcSet } from "@/lib/responsive-image";

export interface HeroAction {
  label: string;
  href?: string;
  onClick?: () => void;
}

export { SHOP_HERO_IMAGE };

export interface HeroProps {
  /** Target timestamp (ms epoch) for the glass countdown card. */
  dropTarget?: number;
  /** Label for the countdown card (drop name). */
  dropLabel?: string;
  onShop?: () => void;
  grain?: number;
  /** Everything below defaults to the shop's own drop hero. */
  /** The photo; null draws no photo (a Grocery store without one, GA-home). */
  image?: string | null;
  kicker?: ReactNode;
  title?: ReactNode;
  text?: ReactNode;
  primary?: HeroAction;
  secondary?: HeroAction | null;
  /** The glass card on the right; the drop countdown by default, null for none. */
  aside?: ReactNode | null;
  /** The section's least height; 600px by default. A Grocery store passes a
   *  CSS variable that is 520px on a phone (GA-home-p). */
  minHeight?: number | string;
  /** The colour under the photo and its fades; the shop's canvas by default.
   *  A Grocery store passes its page colour, as GA-home draws it. */
  canvas?: string;
}

const scrollToRunway = () =>
  document.getElementById("runway")?.scrollIntoView({ behavior: "smooth" });

export function Hero({
  dropTarget = 0,
  dropLabel,
  onShop,
  grain = 0.18,
  image = SHOP_HERO_IMAGE,
  kicker = "Chapter 02 — The Shadow Cell",
  title,
  text,
  primary,
  secondary,
  aside,
  minHeight = 600,
  canvas = "var(--ink-950)",
}: HeroProps) {
  const main: HeroAction = primary ?? { label: "Shop the drop", onClick: onShop };
  const second: HeroAction | null =
    secondary === undefined ? { label: "Watch the film", onClick: scrollToRunway } : secondary;
  const card = aside === undefined ? <DropCountdown target={dropTarget} label={dropLabel} compact /> : aside;
  return (
    <section
      style={{
        position: "relative",
        minHeight,
        display: "flex",
        alignItems: "flex-end",
        overflow: "hidden",
        background: canvas,
      }}
    >
      {image === null ? null : (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={image}
        srcSet={unsplashSrcSet(image)}
        sizes={HERO_SIZES}
        fetchPriority="high"
        loading="eager"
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
      )}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            `linear-gradient(to top, ${canvas} 6%, transparent 60%), linear-gradient(to right, ${canvas} 0%, transparent 50%)`,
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
            {kicker}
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
            {title ?? (
              <>
                Precision
                <br />
                worn as{" "}
                <span style={{ fontStyle: "italic", color: "var(--primary)" }}>armour</span>.
              </>
            )}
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
            {text ?? (
              <>
                A limited cut of 120 pieces. Cut, dyed and finished in Johannesburg. Once
                it&apos;s gone, it stays gone.
              </>
            )}
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <SMButton variant="solid" size="lg" iconAfter="arrow_forward" href={main.href} onClick={main.onClick}>
              {main.label}
            </SMButton>
            {second ? (
              <SMButton variant="outline" size="lg" href={second.href} onClick={second.onClick}>
                {second.label}
              </SMButton>
            ) : null}
          </div>
        </div>
        {card === null ? null : (
        <div
          style={{
            background: "color-mix(in srgb, var(--bg-surface) 70%, transparent)",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-md)",
            padding: "20px 24px",
            backdropFilter: "blur(8px)",
          }}
        >
          {card}
        </div>
        )}
      </div>
    </section>
  );
}

export default Hero;
