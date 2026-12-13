"use client";
import { useServerForm } from "@/components/platform/serverForm";
import { formatRand } from "@/lib/plans";
import type { PublicProduct } from "@/lib/shop/store";
import { useCart } from "./useCart";
import styles from "./storefront.module.css";

export interface CheckoutState {
  error?: string;
  fieldErrors?: Record<string, string>;
}

export function CheckoutForm({
  slug,
  products,
  deliveryCents,
  action,
}: {
  slug: string;
  products: PublicProduct[];
  deliveryCents: number;
  action: (state: CheckoutState, formData: FormData) => Promise<CheckoutState>;
}) {
  const { state, pending, formProps } = useServerForm<CheckoutState>(action, {});
  const { lines, ready } = useCart(slug);
  const byId = new Map(products.map((p) => [p.id, p]));
  const known = lines.filter((l) => byId.has(l.productId));

  if (!ready) return <p className={styles.muted}>Loading your cart…</p>;
  if (known.length === 0) {
    return (
      <div>
        <p>Your cart is empty.</p>
        <a className={styles.btnPrimary} href={`/${slug}`}>
          Keep shopping
        </a>
      </div>
    );
  }

  const subtotal = known.reduce((sum, l) => sum + byId.get(l.productId)!.priceCents * l.qty, 0);
  const fe = state.fieldErrors ?? {};
  const errorId = (k: string) => (fe[k] ? `err-${k}` : undefined);

  return (
    <div className={styles.columns}>
      <form {...formProps} className={styles.form} noValidate={false}>
        {state.error ? (
          <p className={styles.error} role="alert">
            {state.error}
          </p>
        ) : null}
        <input type="hidden" name="lines" value={JSON.stringify(known)} />
        <div className={styles.field}>
          <label className={styles.label} htmlFor="co-name">
            Your name
          </label>
          <input
            id="co-name"
            name="name"
            className={styles.input}
            required
            maxLength={120}
            autoComplete="name"
            aria-invalid={fe.name ? true : undefined}
            aria-describedby={errorId("name")}
          />
          {fe.name ? (
            <p id="err-name" className={styles.fieldError}>
              {fe.name}
            </p>
          ) : null}
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="co-email">
            Email
          </label>
          <input
            id="co-email"
            name="email"
            type="email"
            className={styles.input}
            required
            maxLength={254}
            autoComplete="email"
            aria-invalid={fe.email ? true : undefined}
            aria-describedby={errorId("email")}
          />
          {fe.email ? (
            <p id="err-email" className={styles.fieldError}>
              {fe.email}
            </p>
          ) : null}
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="co-phone">
            Phone (optional)
          </label>
          <input
            id="co-phone"
            name="phone"
            type="tel"
            className={styles.input}
            maxLength={20}
            autoComplete="tel"
            aria-invalid={fe.phone ? true : undefined}
            aria-describedby={errorId("phone")}
          />
          {fe.phone ? (
            <p id="err-phone" className={styles.fieldError}>
              {fe.phone}
            </p>
          ) : null}
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="co-address">
            Delivery address
          </label>
          <textarea
            id="co-address"
            name="address"
            className={styles.textarea}
            required
            maxLength={500}
            autoComplete="street-address"
            aria-invalid={fe.address ? true : undefined}
            aria-describedby={errorId("address")}
          />
          {fe.address ? (
            <p id="err-address" className={styles.fieldError}>
              {fe.address}
            </p>
          ) : null}
        </div>
        <button type="submit" className={styles.btnPrimary} disabled={pending}>
          {pending ? "Placing your order…" : "Continue to payment"}
        </button>
        <p className={`${styles.small} ${styles.muted}`}>
          You&apos;ll pay on PayFast&apos;s secure page. The store gets your name, email, phone and address to deliver
          your order.
        </p>
      </form>
      <aside className={styles.summary} aria-label="Order summary">
        <h2 className={styles.h2}>Your order</h2>
        <ul className={styles.summaryLines}>
          {known.map((l) => {
            const p = byId.get(l.productId)!;
            return (
              <li key={l.productId}>
                <span>
                  {p.name} × {l.qty}
                </span>
                <span>{formatRand(p.priceCents * l.qty)}</span>
              </li>
            );
          })}
        </ul>
        <dl className={styles.totals}>
          <dt>Subtotal</dt>
          <dd>{formatRand(subtotal)}</dd>
          <dt>Delivery</dt>
          <dd>{deliveryCents > 0 ? formatRand(deliveryCents) : "Free"}</dd>
          <dt className={styles.totalRow}>Total</dt>
          <dd className={styles.totalRow}>{formatRand(subtotal + deliveryCents)}</dd>
        </dl>
        <a href={`/${slug}/cart`}>Change cart</a>
      </aside>
    </div>
  );
}
