// A store's checkout in the original shop's checkout design (designs
// checkout.jsx and app/checkout/Checkout.module.css): numbered steps for
// Contact, Delivery address and Payment, with the order summary card beside
// them. There are no card fields: the shopper pays on PayFast's own page, and
// the order counts as paid only when PayFast confirms it to the server.
"use client";

import { useEffect, useState } from "react";
import { useServerForm } from "@/components/platform/serverForm";
import { Kicker, SMButton, SMIcon } from "@/components/ui";
import { useCart } from "@/app/cart/CartProvider";
import { PageHead } from "@/app/cart/CartPageView";
import styles from "@/app/checkout/Checkout.module.css";
import { formatRand } from "@/lib/plans";
import { OrderLines } from "./OrderLines";

export interface CheckoutState {
  error?: string;
  fieldErrors?: Record<string, string>;
}

interface Contact {
  email: string;
  phone: string;
}
interface Ship {
  name: string;
  street: string;
  city: string;
  code: string;
  province: string;
}

/** The delivery address as one block of text, the way the store's order keeps it. */
export function joinAddress(s: Pick<Ship, "street" | "city" | "code" | "province">): string {
  return [s.street, s.city, s.code, s.province]
    .map((v) => v.trim())
    .filter(Boolean)
    .join(", ");
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[0-9+() -]*$/;

function CheckoutField({
  id,
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  error,
  half = false,
  autoComplete,
  maxLength,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  error?: string;
  half?: boolean;
  autoComplete?: string;
  maxLength: number;
}) {
  return (
    <label
      htmlFor={id}
      style={{ display: "flex", flexDirection: "column", gap: 7, flex: half ? "1 1 0" : "1 1 100%", minWidth: half ? 0 : "100%" }}
    >
      <Kicker style={{ fontSize: 10 }}>{label}</Kicker>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        maxLength={maxLength}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        style={{
          height: 46,
          padding: "0 14px",
          background: "var(--bg-surface)",
          border: `1px solid ${error ? "var(--primary)" : "var(--border-strong)"}`,
          borderRadius: "var(--radius-sm)",
          color: "var(--fg-heading)",
          fontFamily: "var(--font-sans)",
          fontSize: 14,
          outline: "none",
        }}
      />
      {error && (
        <span id={`${id}-error`} style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--primary)" }}>
          {error}
        </span>
      )}
    </label>
  );
}

function CheckoutStep({
  n,
  title,
  children,
  done,
  active,
  onEdit,
}: {
  n: string;
  title: string;
  children: React.ReactNode;
  done: boolean;
  active: boolean;
  onEdit: () => void;
}) {
  return (
    <div style={{ borderBottom: "1px solid var(--border-default)", padding: "24px 0" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: active ? 20 : 0 }}>
        <span
          style={{
            width: 26,
            height: 26,
            borderRadius: "50%",
            border: `1px solid ${active || done ? "var(--fg-heading)" : "var(--border-strong)"}`,
            background: done ? "var(--fg-heading)" : "transparent",
            color: done ? "var(--bg-page)" : active ? "var(--fg-heading)" : "var(--fg-muted)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: "var(--font-mono)",
            fontSize: 12,
            flexShrink: 0,
          }}
        >
          {done ? <SMIcon name="check" size={14} /> : n}
        </span>
        <h2
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 24,
            fontWeight: 400,
            color: active || done ? "var(--fg-heading)" : "var(--fg-muted)",
            margin: 0,
            flex: 1,
          }}
        >
          {title}
        </h2>
        {done && !active && (
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Edit ${title.toLowerCase()}`}
            style={{
              background: "transparent",
              border: 0,
              color: "var(--fg-muted)",
              cursor: "pointer",
              fontFamily: "var(--font-mono)",
              fontSize: 11,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            Edit
          </button>
        )}
      </div>
      {active && <div className={styles.stepBody}>{children}</div>}
    </div>
  );
}

const STEP_OF: Record<string, number> = { email: 1, phone: 1, name: 2, address: 2 };

/** The server's general message shows unless every problem sits beside a field. */
export function showGeneralError(fieldErrors: Record<string, string> | undefined): boolean {
  const keys = Object.keys(fieldErrors ?? {});
  return keys.length === 0 || keys.some((k) => !(k in STEP_OF));
}

export function CheckoutForm({
  slug,
  isDemo,
  action,
}: {
  slug: string;
  isDemo: boolean;
  action: (state: CheckoutState, formData: FormData) => Promise<CheckoutState>;
}) {
  const { state, pending, formProps } = useServerForm<CheckoutState>(action, {});
  const { cart, loading, meta } = useCart();
  const [step, setStep] = useState(1);
  const [contact, setContact] = useState<Contact>({ email: "", phone: "" });
  const [ship, setShip] = useState<Ship>({ name: "", street: "", city: "", code: "", province: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});

  // A problem the server found sends the shopper back to the step it belongs to.
  useEffect(() => {
    const fe = state.fieldErrors ?? {};
    const steps = Object.keys(fe)
      .map((k) => STEP_OF[k])
      .filter((n): n is number => n !== undefined);
    if (steps.length > 0) setStep(Math.min(...steps));
    setErrors({
      ...(fe.email ? { email: fe.email } : {}),
      ...(fe.phone ? { phone: fe.phone } : {}),
      ...(fe.name ? { name: fe.name } : {}),
      ...(fe.address ? { street: fe.address } : {}),
    });
  }, [state]);

  if (loading) {
    return (
      <main>
        <PageHead kicker="Checkout" title="Checkout" />
        <section className={styles.section}>
          <Kicker style={{ display: "block" }}>Loading your bag…</Kicker>
        </section>
      </main>
    );
  }

  if (cart.lines.length === 0) {
    return (
      <main>
        <PageHead kicker="Checkout" title="Nothing to check out" />
        <section style={{ padding: "32px var(--gutter) 80px", maxWidth: 1100, margin: "0 auto" }}>
          <SMButton variant="solid" size="lg" iconAfter="arrow_forward" href={`/${slug}/shop`}>
            Back to the collection
          </SMButton>
        </section>
      </main>
    );
  }

  const submitContact = () => {
    const e: Record<string, string> = {};
    if (!contact.email.trim()) e.email = "Required";
    else if (!EMAIL_RE.test(contact.email.trim())) e.email = "Enter a valid email";
    if (!PHONE_RE.test(contact.phone)) e.phone = "Use only numbers, spaces and + ( ) -";
    setErrors(e);
    if (Object.keys(e).length === 0) setStep(2);
  };
  const submitShip = () => {
    const e: Record<string, string> = {};
    if (!ship.name.trim()) e.name = "Required";
    if (!ship.street.trim()) e.street = "Required";
    if (!ship.city.trim()) e.city = "Required";
    if (!ship.code.trim()) e.code = "Required";
    if (joinAddress(ship).length > 500) e.street = "The address is too long";
    setErrors(e);
    if (Object.keys(e).length === 0) setStep(3);
  };

  const lines = cart.lines.map((l) => ({ productId: l.productId, size: l.size, qty: l.qty }));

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
        <a
          href={`/${slug}/shop`}
          style={{
            color: "var(--fg-muted)",
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            textDecoration: "none",
          }}
        >
          ← Continue shopping
        </a>
      </section>

      <section className={styles.section}>
        <div className={styles.layout}>
          <div className={styles.steps}>
            {state.error && showGeneralError(state.fieldErrors) ? (
              <div role="alert" style={{ paddingTop: 16 }}>
                <Kicker color="var(--primary)">{state.error}</Kicker>
              </div>
            ) : null}

            <CheckoutStep n="1" title="Contact" active={step === 1} done={step > 1} onEdit={() => setStep(1)}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
                <CheckoutField
                  id="co-email"
                  label="Email"
                  type="email"
                  value={contact.email}
                  onChange={(v) => setContact({ ...contact, email: v })}
                  placeholder="you@email.com"
                  error={errors.email}
                  autoComplete="email"
                  maxLength={254}
                />
                <CheckoutField
                  id="co-phone"
                  label="Phone (optional)"
                  type="tel"
                  value={contact.phone}
                  onChange={(v) => setContact({ ...contact, phone: v })}
                  placeholder="+27 82 000 0000"
                  error={errors.phone}
                  autoComplete="tel"
                  maxLength={20}
                />
              </div>
              <div style={{ marginTop: 18 }}>
                <SMButton variant="solid" onClick={submitContact} iconAfter="arrow_forward">
                  Continue to delivery
                </SMButton>
              </div>
            </CheckoutStep>

            <CheckoutStep n="2" title="Delivery address" active={step === 2} done={step > 2} onEdit={() => setStep(2)}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
                <CheckoutField
                  id="co-name"
                  label="Full name"
                  value={ship.name}
                  onChange={(v) => setShip({ ...ship, name: v })}
                  placeholder="First and last name"
                  error={errors.name}
                  autoComplete="name"
                  maxLength={120}
                />
                <CheckoutField
                  id="co-street"
                  label="Street address"
                  value={ship.street}
                  onChange={(v) => setShip({ ...ship, street: v })}
                  placeholder="12 Fox Street"
                  error={errors.street}
                  autoComplete="street-address"
                  maxLength={300}
                />
                <CheckoutField
                  half
                  id="co-city"
                  label="City"
                  value={ship.city}
                  onChange={(v) => setShip({ ...ship, city: v })}
                  placeholder="Johannesburg"
                  error={errors.city}
                  autoComplete="address-level2"
                  maxLength={80}
                />
                <CheckoutField
                  half
                  id="co-code"
                  label="Postal code"
                  value={ship.code}
                  onChange={(v) => setShip({ ...ship, code: v })}
                  placeholder="2094"
                  error={errors.code}
                  autoComplete="postal-code"
                  maxLength={10}
                />
                <CheckoutField
                  id="co-province"
                  label="Province (optional)"
                  value={ship.province}
                  onChange={(v) => setShip({ ...ship, province: v })}
                  placeholder="Gauteng"
                  autoComplete="address-level1"
                  maxLength={40}
                />
              </div>
              <div style={{ marginTop: 20 }}>
                <SMButton variant="solid" onClick={submitShip} iconAfter="arrow_forward">
                  Continue to payment
                </SMButton>
              </div>
            </CheckoutStep>

            <CheckoutStep n="3" title="Payment" active={step === 3} done={false} onEdit={() => setStep(3)}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
                <SMIcon name="lock" size={14} color="var(--fg-muted)" />
                <Kicker style={{ fontSize: 10 }}>Encrypted · PayFast secure gateway</Kicker>
              </div>
              <p style={{ fontFamily: "var(--font-sans)", fontSize: 14, color: "var(--fg-body)", lineHeight: 1.7, margin: 0 }}>
                You&apos;ll pay on PayFast&apos;s secure page, so your card details never reach this store. The store
                gets your name, email, phone and address to deliver your order.
                {isDemo ? " This is a demo store: PayFast's test mode, nothing is charged." : ""}
              </p>
              <form {...formProps} className={styles.placeBar} style={{ marginTop: 20 }}>
                <input type="hidden" name="name" value={ship.name} />
                <input type="hidden" name="email" value={contact.email} />
                <input type="hidden" name="phone" value={contact.phone} />
                <input type="hidden" name="address" value={joinAddress(ship)} />
                <input type="hidden" name="lines" value={JSON.stringify(lines)} />
                <SMButton type="submit" variant="solid" full size="lg" disabled={pending} iconAfter={pending ? undefined : "lock"}>
                  {pending ? "Placing your order…" : `Pay ${formatRand(cart.total)}`}
                </SMButton>
              </form>
            </CheckoutStep>
          </div>

          <aside className={styles.summary} aria-label="Order summary">
            <OrderLines
              items={cart.lines.map((l) => ({
                key: l.id,
                name: l.name,
                size: l.size,
                qty: l.qty,
                unitCents: l.price,
                image: l.image,
              }))}
              subtotalCents={cart.subtotal}
              deliveryCents={cart.shipping}
              totalCents={cart.total}
              freeDeliveryLine={meta?.freeDeliveryLine}
            />
            <a
              href={`/${slug}/cart`}
              style={{
                display: "inline-block",
                marginTop: 16,
                color: "var(--fg-muted)",
                fontFamily: "var(--font-mono)",
                fontSize: 11,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
              }}
            >
              Change bag
            </a>
          </aside>
        </div>
      </section>
    </main>
  );
}
