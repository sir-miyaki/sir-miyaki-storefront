// Items, quantities and totals of a placed order. Never the shopper's
// address or email: anyone with the reference can open these pages.
import { formatRand } from "@/lib/plans";
import styles from "./storefront.module.css";

export interface SummaryOrder {
  reference: string;
  subtotalCents: number;
  deliveryCents: number;
  totalCents: number;
  lines: Array<{ id: string; name: string; unitCents: number; qty: number }>;
}

export function OrderSummary({ order }: { order: SummaryOrder }) {
  return (
    <aside className={styles.summary} aria-label="Order summary">
      <h2 className={styles.h2}>Order {order.reference}</h2>
      <ul className={styles.summaryLines}>
        {order.lines.map((l) => (
          <li key={l.id}>
            <span>
              {l.name} × {l.qty}
            </span>
            <span>{formatRand(l.unitCents * l.qty)}</span>
          </li>
        ))}
      </ul>
      <dl className={styles.totals}>
        <dt>Subtotal</dt>
        <dd>{formatRand(order.subtotalCents)}</dd>
        <dt>Delivery</dt>
        <dd>{order.deliveryCents > 0 ? formatRand(order.deliveryCents) : "Free"}</dd>
        <dt className={styles.totalRow}>Total</dt>
        <dd className={styles.totalRow}>{formatRand(order.totalCents)}</dd>
      </dl>
    </aside>
  );
}
