// A collect order's own body on the order page (second canvas, step 11):
// OC-order (paid, to pack), OC-ready (marked ready: the shopper was emailed)
// and OC-collected (done), phone and computer. Mark ready to collect and Mark
// collected are the owner's only; staff see the same page without them.
import type React from "react";
import { Panel, ownerStyles as o } from "@/components/owner/OwnerPage";
import { ActionForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import { formatRand } from "@/lib/plans";
import { placeLine } from "@/lib/dashboard/collection";
import { dayTime, itemLabel } from "@/lib/dashboard/order-documents";
import styles from "../Orders.module.css";
import c from "./Collect.module.css";

export interface CollectOrderProps {
  stage: "order" | "ready" | "collected";
  order: {
    reference: string;
    name: string;
    totalCents: number;
    discountCode: string | null;
    discountCents: number;
    paidAt: Date | null;
    readyAt: Date | null;
    collectedAt: Date | null;
    lines: { id: string; name: string; size: string; qty: number; unitCents: number }[];
  };
  first: string;
  short: string;
  provider: string;
  where: string;
  ordersHref: string;
  /** The owner's mark for this stage, or null for staff. */
  mark: ((form: FormData) => Promise<void>) | null;
  /** OR-cancel's Cancel order link beside the mark, when the owner may cancel. */
  cancel?: React.ReactNode;
}

/** The note after a mark (OC-ready, OC-collected). */
export function CollectDone({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className={c.done}>
      <span className={c.doneIcon}>
        <SMIcon name="check_circle" />
      </span>
      <span>{children}</span>
    </div>
  );
}

/** The tags under the reference: Paid with "Collect from your store" or
 *  "Ready to collect", and Collected alone once it's done. */
export function CollectTags({ stage }: { stage: CollectOrderProps["stage"] }) {
  const tag = (cls: string, icon: string, label: string) => (
    <span className={`${styles.tag} ${cls}`}>
      <SMIcon name={icon} size={14} />
      {label}
    </span>
  );
  if (stage === "collected") return <div className={styles.tags}>{tag(c.tagSoft, "check", "Collected")}</div>;
  return (
    <div className={styles.tags}>
      {tag(styles.tagPaid, "payments", "Paid")}
      {stage === "ready" ? tag(c.tagReady, "inventory_2", "Ready to collect") : tag(c.tagSoft, "storefront", "Collect from your store")}
    </div>
  );
}

export function CollectOrder({ stage, order, first, short, provider, where, ordersHref, mark, cancel }: CollectOrderProps) {
  if (stage === "collected") {
    return (
      <>
        <Panel title="What happened" labelledBy="happened-h">
          <div className={c.lines6}>
            {order.paidAt ? <p className={c.event}>{`Paid through ${provider}, ${dayTime(order.paidAt)}`}</p> : null}
            {order.readyAt ? <p className={c.event}>{`You marked it ready, ${dayTime(order.readyAt)}`}</p> : null}
            {order.collectedAt ? <p className={c.event}>{`${first} collected it, ${dayTime(order.collectedAt)}`}</p> : null}
          </div>
        </Panel>
        <div className={c.row}>
          <a href={ordersHref} className={`${o.btn} ${o.btnQuiet}`}>
            Back to orders
          </a>
        </div>
      </>
    );
  }
  const place = placeLine(where);
  return (
    <>
      <div className={styles.grid}>
        <Panel title="Items" labelledBy="items-h">
          <ul className={styles.items}>
            {order.lines.map((l) => (
              <li key={l.id} className={styles.item}>
                <span className={styles.itemName}>{itemLabel(l)}</span>
                <span className={styles.amount}>{formatRand(l.unitCents * l.qty)}</span>
              </li>
            ))}
            {order.discountCode && order.discountCents > 0 ? (
              <li className={styles.item}>
                <span className={styles.itemName}>Discount · {order.discountCode}</span>
                <span className={styles.amount}>−{formatRand(order.discountCents)}</span>
              </li>
            ) : null}
            <li className={styles.item}>
              <span className={styles.itemName}>Collection</span>
              <span className={styles.amount}>Free</span>
            </li>
            <li className={styles.total}>
              <span>Total paid</span>
              <span className={styles.amount}>{formatRand(order.totalCents)}</span>
            </li>
          </ul>
        </Panel>
        <Panel title="Collection" labelledBy="collect-h">
          <div className={c.lines}>
            {stage === "order" ? (
              <>
                {/* Not drawn: a store with no collection address. */}
                <p className={c.big}>{place ? `${short} collects from ${place}.` : `${short} collects from your store.`}</p>
                <p className={c.small}>{`Pack the order, then mark it ready. We email ${first} to come and collect it.`}</p>
              </>
            ) : (
              <>
                <p className={c.big}>{`${first} brings the order number, ${order.reference}, or shows the email.`}</p>
                <p className={c.small}>{`When ${first} has it, mark it collected so the order is done.`}</p>
              </>
            )}
          </div>
        </Panel>
      </div>
      {mark || cancel ? (
        <div className={c.row}>
          {mark ? (
            <ActionForm action={mark} className={c.form}>
              <button type="submit" className={`${o.btn} ${o.btnMain}`}>
                <SMIcon name={stage === "order" ? "inventory_2" : "check"} />
                {stage === "order" ? "Mark ready to collect" : "Mark collected"}
              </button>
            </ActionForm>
          ) : null}
          {cancel}
        </div>
      ) : null}
    </>
  );
}
