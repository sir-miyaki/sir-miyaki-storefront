// Sir Miyaki — Lookbook tile (editorial masonry cell). Ported verbatim from
// LookTile in designs/components/lookbook.jsx: image with hover zoom, mono
// number watermark, and a hover credit bar exposing the "Shop" affordance.
// Client component (local hover state). The whole tile is a link into the shop
// so it doubles as the prototype's "Shop this look" CTA. The desktop `tall`/
// `wide` grid spans are applied via data-span (see page.tsx CSS); they collapse
// to a single column on phone per the mobile-first contract.
"use client";

import { useState } from "react";
import Link from "next/link";
import { SMIcon } from "@/components/ui";
import type { SMLook } from "@/lib/sm-api";

export interface LookTileProps {
  look: SMLook;
  /** Where the tile / "Shop this look" affordance links to (PLP). */
  href: string;
}

export function LookTile({ look, href }: LookTileProps) {
  const [hover, setHover] = useState(false);
  return (
    <Link
      href={href}
      data-span={look.span}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      aria-label={`Shop the look — ${look.title}`}
      style={{
        position: "relative",
        display: "block",
        overflow: "hidden",
        borderRadius: "var(--radius-md)",
        background: "var(--bg-raised)",
        cursor: "pointer",
        textDecoration: "none",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={look.image}
        alt=""
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transition: "transform 700ms cubic-bezier(0.4,0,0.2,1)",
          transform: hover ? "scale(1.05)" : "scale(1)",
        }}
      />
      {/* Number watermark */}
      <span
        style={{
          position: "absolute",
          top: 14,
          left: 16,
          fontFamily: "var(--font-mono)",
          fontSize: 12,
          letterSpacing: "0.2em",
          color: "var(--fg-on-dark)",
          mixBlendMode: "difference",
        }}
      >
        {look.n}
      </span>
      {/* Hover credit bar */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          padding: "18px 16px 14px",
          background: "linear-gradient(to top, rgba(13,13,13,0.85), transparent)",
          transform: hover ? "translateY(0)" : "translateY(4px)",
          opacity: hover ? 1 : 0.85,
          transition: "all 280ms",
        }}
      >
        <div
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 22,
            color: "#f5f5f5",
            lineHeight: 1,
          }}
        >
          {look.title}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: 6,
          }}
        >
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 10,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: "rgba(245,245,245,0.7)",
            }}
          >
            {look.credit}
          </span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontFamily: "var(--font-mono)",
              fontSize: 10,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: "#f5f5f5",
              opacity: hover ? 1 : 0,
              transition: "opacity 200ms",
            }}
          >
            Shop <SMIcon name="arrow_forward" size={12} color="#f5f5f5" />
          </span>
        </div>
      </div>
    </Link>
  );
}

export default LookTile;
