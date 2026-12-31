// The order summary card of the original checkout design (designs checkout.jsx,
// app/checkout/CheckoutSummary): item thumbs with a quantity badge, name, size,
// line price, then Subtotal, Delivery and Total. Amounts are in cents.
import { Kicker, Price } from "@/components/ui";
import { formatRand } from "@/lib/plans";
import { DeliveryLabel } from "./DeliveryLabel";

import { BIG_ITEM_ROW } from "@/lib/shop/big-item";

export interface OrderLineItem {
  key: string;
  name: string;
  /** "" for a product sold without sizes. */
  size: string;
  /** The colour picked (step 16); "" or missing for none. */
  colour?: string;
  /** The name the shopper added (step 16, GF-product); "" or missing for none. */
  personal?: string;
  qty: number;
  unitCents: number;
  image?: string | null;
}

export interface OrderLinesProps {
  items: OrderLineItem[];
  subtotalCents: number;
  deliveryCents: number;
  totalCents: number;
  /** "On orders of R1,500 or more" when the store gives free delivery from an amount. */
  freeDeliveryLine?: string;
  /** The big-item fee (step 16, HD-bag's "Big item delivery, two people"); 0 leaves the row out. */
  bigItemCents?: number;
  /** A gift store's rows after them (step 16): the wrap and "Send it ahead". */
  extras?: { label: string; cents: number }[];
}

export function OrderLines({ items, subtotalCents, deliveryCents, totalCents, freeDeliveryLine, bigItemCents = 0, extras = [] }: OrderLinesProps) {
  const count = items.reduce((n, i) => n + i.qty, 0);
  const rows: [string, number][] = [
    ["Subtotal", subtotalCents],
    ["Delivery", deliveryCents],
  ];
  if (bigItemCents > 0) rows.push([BIG_ITEM_ROW, bigItemCents]);
  for (const x of extras) rows.push([x.label, x.cents]);
  return (
    <>
      <Kicker style={{ display: "block", marginBottom: 16 }}>
        Order — {count} item{count === 1 ? "" : "s"}
      </Kicker>
      <div style={{ display: "flex", flexDirection: "column", gap: 14, marginBottom: 18, maxHeight: 260, overflow: "auto" }}>
        {items.map((it) => (
          <div key={it.key} style={{ display: "flex", gap: 12 }}>
            {it.image !== undefined ? (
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
                {it.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- store photos live on other hosts
                  <img src={it.image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : null}
                <QtyBadge qty={it.qty} />
              </div>
            ) : null}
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
                {it.image === undefined ? ` × ${it.qty}` : ""}
              </div>
              {it.size || it.colour || it.personal ? (
                <Kicker style={{ fontSize: 9 }}>{[it.size ? `Size ${it.size}` : "", it.colour ?? "", it.personal ? `Name: ${it.personal}` : ""].filter(Boolean).join(" · ")}</Kicker>
              ) : null}
            </div>
            <Price amount={it.unitCents * it.qty} size={12} cents />
          </div>
        ))}
      </div>
      <div style={{ borderTop: "1px solid var(--border-default)", paddingTop: 14 }}>
        {rows.map(([k, v]) => (
          <div key={k} style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
            <DeliveryLabel label={k} rule={k === "Delivery" ? freeDeliveryLine : undefined} />
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: "var(--fg-heading)" }}>
              {k === "Delivery" && v === 0 ? "Free" : formatRand(v)}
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
          <span style={{ fontFamily: "var(--font-sans)", fontSize: 15, fontWeight: 700, color: "var(--fg-heading)" }}>
            Total
          </span>
          <Price amount={totalCents} size={18} cents />
        </div>
      </div>
    </>
  );
}

function QtyBadge({ qty }: { qty: number }) {
  return (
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
      {qty}
    </span>
  );
}
