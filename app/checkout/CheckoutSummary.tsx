// Sir Miyaki — Checkout order summary (spec 0017).
// Ported verbatim from the <aside> order summary in CheckoutPage
// (designs/components/checkout.jsx). Bound to the server-authoritative cart lines
// (spec 0016). The delivery choice drives the displayed shipping line exactly as
// the prototype does — free standard at/above R1500 — but this is DISPLAY ONLY:
// the backend recomputes the authoritative shipping/total on POST /api/checkout
// (BACKEND.md §3.2). Semantic tokens only.
"use client";

import { Kicker, Price } from "@/components/ui";
import { DELIVERY_OPTS } from "@/lib/sm-api";
import { FREE_SHIP_THRESHOLD, type CartLine } from "@/lib/cart-client";

export interface CheckoutSummaryProps {
  items: CartLine[];
  /** Selected DELIVERY_OPTS id. */
  delivery: string;
}

/** Mirror of the prototype's display math (server stays authoritative). */
export function summaryTotals(items: CartLine[], delivery: string) {
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const deliv = DELIVERY_OPTS.find((d) => d.id === delivery) ?? DELIVERY_OPTS[0];
  const shipping =
    subtotal >= FREE_SHIP_THRESHOLD && delivery === "standard" ? 0 : deliv.price;
  const total = subtotal + shipping;
  return { subtotal, shipping, total };
}

export function CheckoutSummary({ items, delivery }: CheckoutSummaryProps) {
  const { subtotal, shipping, total } = summaryTotals(items, delivery);
  const rows: [string, number][] = [
    ["Subtotal", subtotal],
    ["Shipping", shipping],
  ];

  return (
    <>
      <Kicker style={{ display: "block", marginBottom: 16 }}>
        Order — {items.length} item{items.length > 1 ? "s" : ""}
      </Kicker>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 14,
          marginBottom: 18,
          maxHeight: 260,
          overflow: "auto",
        }}
      >
        {items.map((it) => (
          <div key={it.id} style={{ display: "flex", gap: 12 }}>
            <div
              style={{
                position: "relative",
                width: 52,
                aspectRatio: "3/4",
                borderRadius: "var(--radius-sm)",
                overflow: "hidden",
                background: "var(--bg-raised)",
                flexShrink: 0,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={it.image}
                alt=""
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
              <span
                style={{
                  position: "absolute",
                  top: -6,
                  right: -6,
                  minWidth: 18,
                  height: 18,
                  padding: "0 5px",
                  borderRadius: 9,
                  background: "var(--fg-heading)",
                  color: "var(--bg-page)",
                  fontFamily: "var(--font-mono)",
                  fontSize: 10,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {it.qty}
              </span>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: 13,
                  fontWeight: 600,
                  color: "var(--fg-heading)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {it.name}
              </div>
              <Kicker style={{ fontSize: 9 }}>Size {it.size}</Kicker>
            </div>
            <Price amount={it.price * it.qty} size={12} />
          </div>
        ))}
      </div>
      <div style={{ borderTop: "1px solid var(--border-default)", paddingTop: 14 }}>
        {rows.map(([k, v]) => (
          <div
            key={k}
            style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}
          >
            <span style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--fg-body)" }}>
              {k}
            </span>
            <span
              style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: "var(--fg-heading)" }}
            >
              {v === 0 ? "Free" : "R" + v.toLocaleString("en-ZA")}
            </span>
          </div>
        ))}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            paddingTop: 12,
            borderTop: "1px solid var(--border-default)",
          }}
        >
          <span
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 15,
              fontWeight: 700,
              color: "var(--fg-heading)",
            }}
          >
            Total
          </span>
          <Price amount={total} size={18} />
        </div>
      </div>
    </>
  );
}
