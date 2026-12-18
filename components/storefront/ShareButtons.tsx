// Share links under a store's product, in the original product page's style
// (mono kicker, outline buttons).
"use client";
import { useState } from "react";
import { Kicker, SMButton } from "@/components/ui";

const linkStyle = {
  fontFamily: "var(--font-mono)",
  fontSize: 11,
  letterSpacing: "0.08em",
  textTransform: "uppercase" as const,
  color: "var(--fg-heading)",
  textDecoration: "underline",
  textUnderlineOffset: 3,
};

export function ShareButtons({ url, title, askNumber }: { url: string; title: string; askNumber: string | null }) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const text = `${title} ${url}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Kicker>Share</Kicker>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
        <a style={linkStyle} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
          WhatsApp
        </a>
        <a
          style={linkStyle}
          href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Facebook
        </a>
        <SMButton variant="ghost" size="sm" onClick={copy}>
          Copy link
        </SMButton>
        {askNumber ? (
          <a
            style={linkStyle}
            href={`https://wa.me/${askNumber}?text=${encodeURIComponent(`Hi, I have a question about ${title}: ${url}`)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Ask on WhatsApp
          </a>
        ) : null}
      </div>
      <p role="status" style={{ fontFamily: "var(--font-sans)", fontSize: 12, color: "var(--fg-muted)", margin: 0 }}>
        {copied === "done"
          ? "Link copied."
          : copied === "failed"
            ? `Copy this link: ${url}`
            : "For Instagram, copy the link and paste it in your story or bio."}
      </p>
    </div>
  );
}
