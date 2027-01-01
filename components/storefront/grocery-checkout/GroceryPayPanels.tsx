// A Grocery store's payment pages, as canvas 2 draws them: GR-pay (PayFast
// handover), GR-pending (waiting for PayFast), GR-failed, GR-cancelled and
// GN-order (order placed). The words left, the order summary right; one
// column on a phone. Only PayFast's verified notice makes GN-order show
// (app/[store]/order/[ref]).
import type { ReactNode } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import { formatRand } from "@/lib/plans";
import styles from "./GroceryCheckout.module.css";

export interface PanelOrder {
  reference: string;
  subtotalCents: number;
  deliveryCents: number;
  totalCents: number;
  discountCode: string | null;
  discountCents: number;
  collect: boolean;
}

/** The order summary card the payment pages draw. A discount line shows only
 *  for an order with a code, as GR-checkout-code draws it. */
export function PanelSummary({ order }: { order: PanelOrder }) {
  return (
    <aside className={styles.summary} aria-label="Order summary">
      <span className={styles.sumKick}>Order summary</span>
      <div className={styles.sumRow}>
        <span className={styles.sumLabel}>Subtotal</span>
        <span className={styles.pr}>{formatRand(order.subtotalCents)}</span>
      </div>
      {order.discountCode && order.discountCents > 0 ? (
        <div className={styles.sumRow}>
          <span className={styles.sumLabel}>Discount · {order.discountCode}</span>
          <span className={styles.pr}>−{formatRand(order.discountCents)}</span>
        </div>
      ) : null}
      <div className={styles.sumRow}>
        <span className={styles.sumLabel}>{order.collect ? "Collection" : "Delivery"}</span>
        <span className={styles.pr}>{order.collect && order.deliveryCents === 0 ? "Free" : formatRand(order.deliveryCents)}</span>
      </div>
      <div className={styles.sumTotal}>
        <span className={styles.totalLabel}>Total</span>
        <span className={styles.totalValue}>{formatRand(order.totalCents)}</span>
      </div>
      <span className={styles.secure}>
        <SMIcon name="lock" size={14} />
        Secure payment on PayFast
      </span>
    </aside>
  );
}

export function PayPanel({
  icon,
  kicker,
  title,
  children,
  actions,
  after,
  card,
  order,
}: {
  icon: string;
  kicker: string;
  title: string;
  children: ReactNode;
  actions: ReactNode;
  after?: ReactNode;
  /** GR-order-collect's Collect from card, under the words. */
  card?: ReactNode;
  order: PanelOrder;
}) {
  return (
    <main>
      <section className={styles.panel}>
        <div className={styles.panelText}>
          <SMIcon name={icon} size={32} />
          <span className={styles.k} style={{ display: "block" }}>
            {kicker}
          </span>
          <h1 className={styles.h1p}>{title}</h1>
          <p className={styles.panelBody}>{children}</p>
          {card}
          <div className={styles.btns}>{actions}</div>
          {after}
        </div>
        <PanelSummary order={order} />
      </section>
    </main>
  );
}

/** A drawn button that is a link. */
export function PanelLink({ href, kind, icon, iconAfter, children }: { href: string; kind: "solid" | "out"; icon?: string; iconAfter?: string; children: ReactNode }) {
  return (
    <a className={`${styles.b} ${styles.lg} ${styles[kind]}`} href={href}>
      {icon ? <SMIcon name={icon} size={16} /> : null}
      {children}
      {iconAfter ? <SMIcon name={iconAfter} size={16} /> : null}
    </a>
  );
}

/** GR-order-collect's Collect from card. */
export function CollectCard({ place, open }: { place: string; open: string }) {
  return (
    <div className={`${styles.collectCard} ${styles.collectCardNarrow}`}>
      <span className={styles.k10}>Collect from</span>
      <span className={styles.collectPlace}>
        <SMIcon name="storefront" size={18} />
        <span>{place}</span>
      </span>
      <span className={styles.collectOpen}>{open}</span>
    </div>
  );
}

export const panelStyles = styles;
