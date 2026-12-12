// Sir Miyaki — /checkout flow (spec 0017). Ported from CheckoutPage in
// designs/components/checkout.jsx: contact → shipping → delivery → payment, with
// per-step inline validation and a sticky order summary. Bound to the
// server-authoritative cart (spec 0016, via useCart) and to the checkout seam
// (placeOrder → SM_API.createCheckout → POST /api/checkout, spec 0008/0023).
//
// Card fields are entry-only: they live in local state for the PayFast gateway
// handoff and are NEVER included in the placeOrder payload (POPIA §3.7). On a
// successful order we clear the cart and route to /order/:id. Server rejections
// (validation / sold-out / not-purchasable) are surfaced inline, never crash.
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Kicker, SMButton, SMIcon } from "@/components/ui";
import { DELIVERY_OPTS } from "@/lib/sm-api";
import { FREE_SHIP_THRESHOLD } from "@/lib/cart-client";
import { useCart } from "../cart/CartProvider";
import { CheckoutField, CheckoutStep } from "./CheckoutStep";
import { CheckoutSummary, summaryTotals } from "./CheckoutSummary";
import { placeOrder, CheckoutError } from "./checkout-client";
import styles from "./Checkout.module.css";

type Errors = Record<string, string>;

function PageHead({ kicker, title }: { kicker: string; title: string }) {
  return (
    <section style={{ padding: "48px var(--gutter) 0" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <Kicker style={{ display: "block", marginBottom: 14 }}>{kicker}</Kicker>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "clamp(40px, 6vw, 64px)",
            color: "var(--fg-heading)",
            margin: 0,
            lineHeight: 0.95,
          }}
        >
          {title}
        </h1>
      </div>
    </section>
  );
}

export function CheckoutPageView() {
  const router = useRouter();
  const { cart, loading, remove } = useCart();
  const items = cart.lines;

  const [step, setStep] = useState(1);
  const [contact, setContact] = useState({ email: "", phone: "" });
  const [ship, setShip] = useState({ first: "", last: "", addr: "", city: "", code: "", province: "" });
  const [delivery, setDelivery] = useState("standard");
  // Card fields are entry-only — never sent beyond the PayFast gateway boundary.
  const [pay, setPay] = useState({ name: "", card: "", exp: "", cvv: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [placing, setPlacing] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const goShop = () => router.push("/shop");

  // First load — keep the frame stable, avoid flashing the empty state.
  if (loading) {
    return (
      <main>
        <section
          style={{
            padding: "40px var(--gutter) 80px",
            maxWidth: 1100,
            margin: "0 auto",
          }}
        >
          <Kicker style={{ display: "block" }}>Loading checkout…</Kicker>
        </section>
      </main>
    );
  }

  if (!items.length) {
    return (
      <main>
        <PageHead kicker="Checkout" title="Nothing to check out" />
        <section style={{ padding: "32px var(--gutter) 80px", maxWidth: 1100, margin: "0 auto" }}>
          <SMButton variant="solid" size="lg" iconAfter="arrow_forward" onClick={goShop}>
            Back to the collection
          </SMButton>
        </section>
      </main>
    );
  }

  const { total } = summaryTotals(items, delivery);
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);

  const need = (obj: Record<string, string>, keys: string[]): Errors => {
    const e: Errors = {};
    keys.forEach((k) => {
      if (!String(obj[k] || "").trim()) e[k] = "Required";
    });
    return e;
  };

  const submitContact = () => {
    const e = need(contact, ["email", "phone"]);
    if (contact.email && !contact.email.includes("@")) e.email = "Enter a valid email";
    setErrors(e);
    if (!Object.keys(e).length) setStep(2);
  };
  const submitShip = () => {
    const e = need(ship, ["first", "last", "addr", "city", "code", "province"]);
    setErrors(e);
    if (!Object.keys(e).length) setStep(3);
  };
  const submitPay = async () => {
    const e = need(pay, ["name", "card", "exp", "cvv"]);
    if (pay.card && pay.card.replace(/\s/g, "").length < 12) e.card = "Enter a valid card number";
    setErrors(e);
    if (Object.keys(e).length) return;

    setServerError(null);
    setPlacing(true);
    try {
      // NOTE: only fulfilment data + line identity/qty are sent — never the card.
      const result = await placeOrder({
        contact,
        ship,
        delivery,
        items: items.map((it) => ({ id: it.productId, size: it.size, qty: it.qty })),
      });
      // Clear the bag once the order is confirmed. The cart is cookie-backed
      // (lib/cart.ts) and the checkout endpoint doesn't touch it, so we empty it
      // client-side through the existing seam (remove each line) before routing.
      for (const line of items) {
        await remove(line.id);
      }
      router.push(`/order/${encodeURIComponent(result.id)}`);
    } catch (err) {
      const message =
        err instanceof CheckoutError
          ? err.message
          : "We couldn't place your order. Please try again.";
      setServerError(message);
      setPlacing(false);
    }
  };

  return (
    <main>
      <section
        style={{
          padding: "40px var(--gutter) 12px",
          maxWidth: 1100,
          margin: "0 auto",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <div>
          <Kicker style={{ display: "block", marginBottom: 12 }}>Secure checkout</Kicker>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(36px, 5vw, 56px)",
              color: "var(--fg-heading)",
              margin: 0,
              lineHeight: 0.95,
            }}
          >
            Checkout
          </h1>
        </div>
        <button
          type="button"
          onClick={goShop}
          style={{
            background: "transparent",
            border: 0,
            color: "var(--fg-muted)",
            cursor: "pointer",
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            minHeight: 44,
            padding: "0 4px",
          }}
        >
          ← Continue shopping
        </button>
      </section>

      <section className={styles.section}>
        <div className={styles.layout}>
          {/* Steps */}
          <div className={styles.steps}>
            {/* 1 — Contact */}
            <CheckoutStep
              n="1"
              title="Contact"
              active={step === 1}
              done={step > 1}
              onEdit={() => setStep(1)}
            >
              <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
                <CheckoutField
                  label="Email"
                  type="email"
                  value={contact.email}
                  onChange={(v) => setContact({ ...contact, email: v })}
                  placeholder="you@email.com"
                  error={errors.email}
                  autoComplete="email"
                />
                <CheckoutField
                  label="Phone"
                  value={contact.phone}
                  onChange={(v) => setContact({ ...contact, phone: v })}
                  placeholder="+27 82 000 0000"
                  error={errors.phone}
                  autoComplete="tel"
                />
              </div>
              <div style={{ marginTop: 18 }}>
                <SMButton variant="solid" onClick={submitContact} iconAfter="arrow_forward">
                  Continue to shipping
                </SMButton>
              </div>
            </CheckoutStep>

            {/* 2 — Shipping */}
            <CheckoutStep
              n="2"
              title="Shipping address"
              active={step === 2}
              done={step > 2}
              onEdit={() => setStep(2)}
            >
              <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
                <CheckoutField
                  half
                  label="First name"
                  value={ship.first}
                  onChange={(v) => setShip({ ...ship, first: v })}
                  placeholder="First"
                  error={errors.first}
                  autoComplete="given-name"
                />
                <CheckoutField
                  half
                  label="Last name"
                  value={ship.last}
                  onChange={(v) => setShip({ ...ship, last: v })}
                  placeholder="Last"
                  error={errors.last}
                  autoComplete="family-name"
                />
                <CheckoutField
                  label="Street address"
                  value={ship.addr}
                  onChange={(v) => setShip({ ...ship, addr: v })}
                  placeholder="12 Fox Street, Maboneng"
                  error={errors.addr}
                  autoComplete="street-address"
                />
                <CheckoutField
                  half
                  label="City"
                  value={ship.city}
                  onChange={(v) => setShip({ ...ship, city: v })}
                  placeholder="Johannesburg"
                  error={errors.city}
                />
                <CheckoutField
                  half
                  label="Postal code"
                  value={ship.code}
                  onChange={(v) => setShip({ ...ship, code: v })}
                  placeholder="2094"
                  error={errors.code}
                  autoComplete="postal-code"
                />
                <CheckoutField
                  label="Province"
                  value={ship.province}
                  onChange={(v) => setShip({ ...ship, province: v })}
                  placeholder="Gauteng"
                  error={errors.province}
                />
              </div>

              <div style={{ marginTop: 24 }}>
                <Kicker style={{ display: "block", marginBottom: 12 }}>Delivery method</Kicker>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {DELIVERY_OPTS.map((d) => {
                    const on = delivery === d.id;
                    const free = d.id === "standard" && subtotal >= FREE_SHIP_THRESHOLD;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDelivery(d.id)}
                        aria-pressed={on}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 14,
                          padding: "14px 16px",
                          minHeight: 44,
                          borderRadius: "var(--radius-sm)",
                          border: `1px solid ${on ? "var(--fg-heading)" : "var(--border-default)"}`,
                          background: on ? "var(--bg-raised)" : "transparent",
                          cursor: "pointer",
                          textAlign: "left",
                        }}
                      >
                        <span
                          style={{
                            width: 16,
                            height: 16,
                            borderRadius: "50%",
                            border: `1px solid ${on ? "var(--fg-heading)" : "var(--border-strong)"}`,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          {on && (
                            <span
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: "50%",
                                background: "var(--primary)",
                              }}
                            />
                          )}
                        </span>
                        <span style={{ flex: 1 }}>
                          <span
                            style={{
                              display: "block",
                              fontFamily: "var(--font-sans)",
                              fontSize: 14,
                              fontWeight: 600,
                              color: "var(--fg-heading)",
                            }}
                          >
                            {d.label}
                          </span>
                          <Kicker style={{ fontSize: 10 }}>{d.note}</Kicker>
                        </span>
                        <span
                          style={{
                            fontFamily: "var(--font-mono)",
                            fontSize: 13,
                            color: "var(--fg-heading)",
                          }}
                        >
                          {free || d.price === 0 ? "Free" : "R" + d.price}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ marginTop: 20 }}>
                <SMButton variant="solid" onClick={submitShip} iconAfter="arrow_forward">
                  Continue to payment
                </SMButton>
              </div>
            </CheckoutStep>

            {/* 3 — Payment (PayFast gateway handoff placeholder; card entry-only) */}
            <CheckoutStep n="3" title="Payment" active={step === 3} done={false} onEdit={() => setStep(3)}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
                <SMIcon name="lock" size={14} color="var(--fg-muted)" />
                <Kicker style={{ fontSize: 10 }}>Encrypted · PayFast secure gateway</Kicker>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
                <CheckoutField
                  label="Name on card"
                  value={pay.name}
                  onChange={(v) => setPay({ ...pay, name: v })}
                  placeholder="As printed on card"
                  error={errors.name}
                  autoComplete="cc-name"
                />
                <CheckoutField
                  label="Card number"
                  value={pay.card}
                  onChange={(v) => setPay({ ...pay, card: v })}
                  placeholder="0000 0000 0000 0000"
                  error={errors.card}
                  autoComplete="cc-number"
                />
                <CheckoutField
                  half
                  label="Expiry"
                  value={pay.exp}
                  onChange={(v) => setPay({ ...pay, exp: v })}
                  placeholder="MM / YY"
                  error={errors.exp}
                  autoComplete="cc-exp"
                />
                <CheckoutField
                  half
                  label="CVV"
                  value={pay.cvv}
                  onChange={(v) => setPay({ ...pay, cvv: v })}
                  placeholder="123"
                  error={errors.cvv}
                  autoComplete="cc-csc"
                />
              </div>
              {serverError && (
                <div style={{ marginTop: 16 }}>
                  <Kicker style={{ fontSize: 10 }} color="var(--primary)">
                    {serverError}
                  </Kicker>
                </div>
              )}
              {/* Desktop: place CTA inline in step 3 (mobile uses the sticky bar). */}
              <div className={styles.placeBar} style={{ marginTop: 20 }}>
                <SMButton
                  variant="solid"
                  full
                  size="lg"
                  onClick={submitPay}
                  disabled={placing}
                  iconAfter={placing ? undefined : "lock"}
                >
                  {placing ? "Placing order…" : `Pay R${total.toLocaleString("en-ZA")}`}
                </SMButton>
              </div>
            </CheckoutStep>
          </div>

          {/* Order summary */}
          <aside className={styles.summary}>
            <CheckoutSummary items={items} delivery={delivery} />
          </aside>
        </div>
      </section>
    </main>
  );
}

export default CheckoutPageView;
