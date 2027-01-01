// Kgosi — product card with hover image-swap, mono price, stock tags.
// Ported from designs/components/commerce.jsx. Hover-swap gated to non-touch by
// the prefers-reduced-motion global rule (transition) + hover capability.
// Links to /product/:id so a tap opens the piece even without an onOpen handler.
"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Price } from "./Price";
import { Tag } from "./Tag";
import { Kicker } from "./Kicker";
import { SMIcon } from "./SMIcon";
import type { SMProduct } from "./types";
import { useImageFade } from "./useImageFade";

export interface ProductCardProps {
  product: SMProduct;
  onOpen?: (product: SMProduct) => void;
  /** "grid" (default) stacks photo over text; "list" puts a small photo beside it. */
  layout?: "grid" | "list";
  /** Short line under the name in the list layout (e.g. the product type). */
  detail?: string;
  /** Where the card links; the shop's own product page by default. */
  href?: string;
  /**
   * "compact" is the small grid card of the grid spec (approved 20 Dec): a
   * square photo, an 8px gap and a 13px name at line height 1.3. Price and the
   * line under the name are unchanged.
   */
  size?: "standard" | "compact";
  /** The line under the name in place of the collection, e.g. "Pantry · R258/litre". */
  kicker?: string;
  /** A light 11px line under the kicker (step 16, PT-home's "R78.43 per kg"). */
  note?: string | null;
  /** An icon before the note (step 16, PH-home's check_circle "Fits your phone"). */
  noteIcon?: "check_circle";
  /** The was-price before the price (step 16, TY-home); after it elsewhere. */
  wasFirst?: boolean;
}

export function ProductCard({ product, onOpen, layout = "grid", detail, href, size = "standard", kicker, note, noteIcon, wasFirst = false }: ProductCardProps) {
  const list = layout === "list";
  const compact = !list && size === "compact";
  const [hover, setHover] = useState(false);
  // On phones a tap fires mouseenter too; remember the touch so a tap opens the
  // product instead of swapping the photo first.
  const touched = useRef(false);
  const soldOut = !!product.soldOut;
  const fade = useImageFade();
  return (
    // prefetch off: a grid or related rail of cards would each fetch and parse
    // its product's router data after load (fix/pdp-blocking-time).
    <Link
      prefetch={false}
      href={href ?? `/product/${encodeURIComponent(product.id)}`}
      onClick={(e) => {
        // With a handler (app-router push, wishlist) the caller navigates;
        // without one the real link opens the product page.
        if (onOpen) {
          e.preventDefault();
          onOpen(product);
        }
      }}
      onTouchStart={() => {
        touched.current = true;
      }}
      onMouseEnter={() => {
        if (!touched.current) setHover(true);
      }}
      onMouseLeave={() => setHover(false)}
      style={{
        display: "flex",
        flexDirection: list ? "row" : "column",
        alignItems: list ? "center" : undefined,
        gap: list ? 16 : compact ? 8 : 14,
        textDecoration: "none",
        cursor: "pointer",
      }}
    >
      <div
        style={{
          position: "relative",
          flexShrink: 0,
          width: list ? 96 : undefined,
          aspectRatio: compact ? "1 / 1" : "3 / 4",
          overflow: "hidden",
          background: "var(--bg-raised)",
          borderRadius: "var(--radius-md)",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={fade.ref}
          onLoad={fade.onLoad}
          src={hover && product.hoverImage ? product.hoverImage : product.image}
          alt={product.name}
          // Cards sit below the first screen on phones: wait until they're near,
          // so the photo at the top of the page downloads first.
          loading="lazy"
          decoding="async"
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transition: "transform 600ms cubic-bezier(0.4,0,0.2,1), opacity 400ms",
            transform: hover ? "scale(1.04)" : "scale(1)",
            filter: soldOut ? "grayscale(1) brightness(0.7)" : "none",
            ...fade.style,
          }}
        />
        {!list && (
          <div style={{ position: "absolute", top: 12, left: 12, display: "flex", gap: 6 }}>
            {product.tag && <Tag tone={product.tagTone || "voltage"}>{product.tag}</Tag>}
            {product.badge && <Tag tone="soft">{product.badge}</Tag>}
            {soldOut && <Tag tone="soft">Sold out</Tag>}
          </div>
        )}
        {!list && product.lowStock && !soldOut && (
          <div style={{ position: "absolute", bottom: 12, left: 12 }}>
            <Tag tone="live">{product.lowStockLabel ?? `Only ${product.lowStock} left`}</Tag>
          </div>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1, minWidth: 0 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "baseline",
            gap: list ? 8 : 12,
          }}
        >
          <span
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 13,
              fontWeight: 600,
              color: "var(--fg-heading)",
              letterSpacing: "0.01em",
              lineHeight: compact ? 1.3 : undefined,
            }}
          >
            {product.name}
          </span>
          <Price amount={product.price} compareAt={product.compareAt} size={13} cents={product.cents} wasFirst={wasFirst} />
        </div>
        <Kicker style={{ fontSize: 10 }}>
          {kicker ?? (list && detail ? `${detail} · ${product.collection}` : product.collection)}
        </Kicker>
        {note ? (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: "var(--fg-muted)" }}>
            {noteIcon ? <SMIcon name="check_circle" size={14} /> : null}
            {note}
          </span>
        ) : null}
        {list && (product.tag || soldOut || (product.lowStock && !soldOut)) && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {product.tag && <Tag tone={product.tagTone || "voltage"}>{product.tag}</Tag>}
            {soldOut && <Tag tone="soft">Sold out</Tag>}
            {product.lowStock && !soldOut && <Tag tone="live">Only {product.lowStock} left</Tag>}
          </div>
        )}
      </div>
    </Link>
  );
}

export default ProductCard;
