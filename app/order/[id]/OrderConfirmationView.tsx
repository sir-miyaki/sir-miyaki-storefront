// Sir Miyaki — /order/:id confirmation (spec 0017). Ported from OrderConfirmation
// in designs/components/account.jsx, re-bound to the persisted Order returned by
// GET /api/order/:id (spec 0008) via the swappable checkout-client seam. Centered
// success: check ring, "Order SM-XXXXX · Confirmed", "Thank you.", the receipt
// email line, and a Total / Items / Delivery summary row. Server-authoritative
// totals only; no card data exists on the Order (POPIA §3.7). A failed/unknown
// order surfaces gracefully — never crashes. Semantic tokens only.
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Kicker, SMButton, SMIcon } from "@/components/ui";
import { getOrder, CheckoutError } from "../../checkout/checkout-client";
import { formatZAR } from "@/lib/money";
import type { OrderResponse } from "@/lib/order";

export function OrderConfirmationView({ id }: { id: string }) {
  const router = useRouter();
  const [order, setOrder] = useState<OrderResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const onShop = () => router.push("/shop");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const o = await getOrder(id);
        if (alive) setOrder(o);
      } catch (err) {
        if (alive) {
          setError(
            err instanceof CheckoutError
              ? err.message
              : "We couldn't load this order."
          );
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  if (loading) {
    return (
      <main>
        <section style={{ padding: "80px var(--gutter)", textAlign: "center", maxWidth: 560, margin: "0 auto" }}>
          <Kicker style={{ display: "block" }}>Loading your order…</Kicker>
        </section>
      </main>
    );
  }

  if (error || !order) {
    return (
      <main>
        <section style={{ padding: "80px var(--gutter)", textAlign: "center", maxWidth: 560, margin: "0 auto" }}>
          <Kicker style={{ display: "block", marginBottom: 14 }} color="var(--primary)">
            Order not found
          </Kicker>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(36px, 6vw, 48px)",
              color: "var(--fg-heading)",
              margin: "0 0 16px",
              lineHeight: 1,
            }}
          >
            We couldn&rsquo;t find that order.
          </h1>
          <p
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 15,
              color: "var(--fg-body)",
              lineHeight: 1.7,
              margin: "0 0 28px",
            }}
          >
            {error || "This order may have expired or the link is incorrect."}
          </p>
          <SMButton variant="solid" size="lg" iconAfter="arrow_forward" onClick={onShop}>
            Continue shopping
          </SMButton>
        </section>
      </main>
    );
  }

  const count = order.items.reduce((s, i) => s + i.qty, 0);
  const summaryRows: [string, string][] = [
    ["Total", formatZAR(order.total)],
    ["Items", String(count)],
    ["Delivery", order.delivery.note],
  ];

  return (
    <main>
      <section style={{ padding: "80px var(--gutter)", textAlign: "center", maxWidth: 560, margin: "0 auto" }}>
        <span
          style={{
            display: "inline-flex",
            width: 56,
            height: 56,
            borderRadius: "50%",
            border: "1px solid var(--primary)",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 24,
          }}
        >
          <SMIcon name="check" size={26} color="var(--primary)" />
        </span>
        <Kicker style={{ display: "block", marginBottom: 14 }}>
          Order {order.id} · Confirmed
        </Kicker>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "clamp(36px, 6.7vw, 48px)",
            color: "var(--fg-heading)",
            margin: "0 0 16px",
            lineHeight: 1,
          }}
        >
          Thank you.
        </h1>
        <p
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: 15,
            color: "var(--fg-body)",
            lineHeight: 1.7,
            margin: "0 0 28px",
          }}
        >
          We&rsquo;ve emailed your receipt to {order.contact.email}.{" "}
          {order.delivery.id === "collect"
            ? "Your order will be ready to collect from the Maboneng studio within 24 hours."
            : "The Courier Guy will collect within 2 working days — you'll get a tracking link the moment it ships."}
        </p>
        <div
          style={{
            display: "flex",
            gap: 24,
            justifyContent: "center",
            padding: "20px 0",
            borderTop: "1px solid var(--border-default)",
            borderBottom: "1px solid var(--border-default)",
            marginBottom: 28,
            flexWrap: "wrap",
          }}
        >
          {summaryRows.map(([k, v]) => (
            <div key={k}>
              <Kicker style={{ fontSize: 10, display: "block", marginBottom: 4 }}>{k}</Kicker>
              <span
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: 14,
                  color: "var(--fg-heading)",
                }}
              >
                {v}
              </span>
            </div>
          ))}
        </div>
        <SMButton variant="solid" size="lg" iconAfter="arrow_forward" onClick={onShop}>
          Continue shopping
        </SMButton>
      </section>
    </main>
  );
}

export default OrderConfirmationView;
