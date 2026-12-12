// Sir Miyaki — product card with hover image-swap, mono price, stock tags.
// Ported from designs/components/commerce.jsx. Hover-swap gated to non-touch by
// the prefers-reduced-motion global rule (transition) + hover capability.
// Links to /product/:id so a tap opens the piece even without an onOpen handler.
"use client";

import { useRef, useState } from "react";
import { Price } from "./Price";
import { Tag } from "./Tag";
import { Kicker } from "./Kicker";
import type { SMProduct } from "./types";

export interface ProductCardProps {
  product: SMProduct;
  onOpen?: (product: SMProduct) => void;
}

export function ProductCard({ product, onOpen }: ProductCardProps) {
  const [hover, setHover] = useState(false);
  // On phones a tap fires mouseenter too; remember the touch so a tap opens the
  // product instead of swapping the photo first.
  const touched = useRef(false);
  const soldOut = !!product.soldOut;
  return (
    <a
      href={`/product/${encodeURIComponent(product.id)}`}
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
        flexDirection: "column",
        gap: 14,
        textDecoration: "none",
        cursor: "pointer",
      }}
    >
      <div
        style={{
          position: "relative",
          aspectRatio: "3 / 4",
          overflow: "hidden",
          background: "var(--bg-raised)",
          borderRadius: "var(--radius-md)",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={hover && product.hoverImage ? product.hoverImage : product.image}
          alt={product.name}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transition: "transform 600ms cubic-bezier(0.4,0,0.2,1), opacity 400ms",
            transform: hover ? "scale(1.04)" : "scale(1)",
            filter: soldOut ? "grayscale(1) brightness(0.7)" : "none",
          }}
        />
        <div style={{ position: "absolute", top: 12, left: 12, display: "flex", gap: 6 }}>
          {product.tag && <Tag tone={product.tagTone || "voltage"}>{product.tag}</Tag>}
          {soldOut && <Tag tone="soft">Sold out</Tag>}
        </div>
        {product.lowStock && !soldOut && (
          <div style={{ position: "absolute", bottom: 12, left: 12 }}>
            <Tag tone="live">Only {product.lowStock} left</Tag>
          </div>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            gap: 12,
          }}
        >
          <span
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 13,
              fontWeight: 600,
              color: "var(--fg-heading)",
              letterSpacing: "0.01em",
            }}
          >
            {product.name}
          </span>
          <Price amount={product.price} compareAt={product.compareAt} size={13} />
        </div>
        <Kicker style={{ fontSize: 10 }}>{product.collection}</Kicker>
      </div>
    </a>
  );
}

export default ProductCard;
