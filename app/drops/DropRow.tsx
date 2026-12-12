// Sir Miyaki — a single chapter row on the Drops calendar (spec 0018).
// Verbatim port of DropRow + STATUS_META from designs/components/drops.jsx.
// Alternating 1fr | 1fr split (flip on odd rows); stacks image-over-copy on
// mobile via the .sm-drop-row grid rule in page.tsx. Status treatments:
//   upcoming → DropCountdown(target) + NotifyForm (waitlist)
//   live     → "Shop the drop" → /shop
//   soldout  → grayscale media + "View the lookbook" → /lookbook
"use client";

import Link from "next/link";
import type { SMDrop } from "@/lib/sm-api";
import { Tag, Kicker, SMButton, DropCountdown, type TagTone } from "@/components/ui";
import { NotifyForm } from "./NotifyForm";

const STATUS_META: Record<SMDrop["status"], { tone: TagTone; label: string }> = {
  live: { tone: "live", label: "Live now" },
  upcoming: { tone: "default", label: "Upcoming" },
  soldout: { tone: "soft", label: "Sold out" },
};

export interface DropRowProps {
  drop: SMDrop;
  flip: boolean;
}

export function DropRow({ drop, flip }: DropRowProps) {
  const meta = STATUS_META[drop.status];

  const media = (
    <div
      className="sm-drop-media"
      style={{
        position: "relative",
        aspectRatio: "4/3",
        overflow: "hidden",
        borderRadius: "var(--radius-md)",
        background: "var(--bg-raised)",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={drop.image}
        alt=""
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          filter: drop.status === "soldout" ? "grayscale(0.8) brightness(0.7)" : "none",
        }}
      />
      <span
        style={{
          position: "absolute",
          top: 16,
          left: 18,
          fontFamily: "var(--font-mono)",
          fontSize: "clamp(40px, 8vw, 56px)",
          fontWeight: 500,
          color: "var(--fg-on-dark)",
          mixBlendMode: "difference",
          lineHeight: 1,
          letterSpacing: "-0.02em",
        }}
      >
        {drop.n}
      </span>
    </div>
  );

  const body = (
    <div className="sm-drop-body" style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
        <Tag tone={meta.tone}>{meta.label}</Tag>
        <Kicker>Chapter {drop.n}</Kicker>
      </div>
      <h2
        style={{
          fontFamily: "var(--font-display)",
          fontSize: "clamp(32px, 6.2vw, 44px)",
          color: "var(--fg-heading)",
          margin: "0 0 14px",
          lineHeight: 1,
        }}
      >
        {drop.title}
      </h2>
      <p
        style={{
          fontFamily: "var(--font-sans)",
          fontSize: 15,
          color: "var(--fg-body)",
          lineHeight: 1.65,
          margin: "0 0 18px",
          maxWidth: 440,
        }}
      >
        {drop.blurb}
      </p>

      <div style={{ display: "flex", gap: 24, marginBottom: 22 }}>
        <div>
          <Kicker style={{ fontSize: 10, display: "block", marginBottom: 4 }}>Window</Kicker>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--fg-heading)" }}>
            {drop.window}
          </span>
        </div>
        <div>
          <Kicker style={{ fontSize: 10, display: "block", marginBottom: 4 }}>Run</Kicker>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--fg-heading)" }}>
            {drop.pieces}
          </span>
        </div>
      </div>

      {drop.status === "upcoming" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, alignItems: "flex-start" }}>
          {typeof drop.target === "number" && (
            <DropCountdown target={drop.target} label={"Drop " + drop.n + " — " + drop.title} compact />
          )}
          <NotifyForm dropId={drop.id} />
        </div>
      )}
      {drop.status === "live" && (
        <Link href="/shop" style={{ textDecoration: "none", alignSelf: "flex-start" }}>
          <SMButton variant="solid" iconAfter="arrow_forward">
            Shop the drop
          </SMButton>
        </Link>
      )}
      {drop.status === "soldout" && (
        <Link href="/lookbook" style={{ textDecoration: "none", alignSelf: "flex-start" }}>
          <SMButton variant="outline" iconAfter="arrow_forward">
            View the lookbook
          </SMButton>
        </Link>
      )}
    </div>
  );

  // Desktop: alternate body/media via `flip` (the prototype's 1fr|1fr swap).
  // Mobile: CSS forces media first (image-over-copy) regardless of order.
  return (
    <div className={"sm-drop-row" + (flip ? " sm-drop-row--flip" : "")}>
      {flip ? (
        <>
          {body}
          {media}
        </>
      ) : (
        <>
          {media}
          {body}
        </>
      )}
    </div>
  );
}

export default DropRow;
