// Pieces shared by Customers and Store visits (OS-customers*, FO-visits*).
// Server-safe: no hooks.
import type { ReactNode } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import type { ICON_NAMES } from "@/app/fonts";
import { ownerStyles as o } from "@/components/owner/OwnerPage";
import { CUSTOMER_WORDS as W } from "@/lib/dashboard/customers-words";
import styles from "./Customers.module.css";

/** The page head. With no lead (the empty states) a computer keeps an empty line, as drawn. */
export function Head({ title, lead }: { title: string; lead?: string }) {
  return (
    <div className={styles.headRow}>
      <div className={styles.head}>
        <span className={styles.kick}>Your store</span>
        <h1 className={styles.title}>{title}</h1>
        {lead ? <p className={styles.lead}>{lead}</p> : <p className={`${styles.lead} ${styles.leadEmpty}`} aria-hidden="true" />}
      </div>
      <div className={styles.headTail} />
    </div>
  );
}

export function Empty({ id, icon, title, lead, children }: { id: string; icon: (typeof ICON_NAMES)[number]; title: string; lead: string; children: ReactNode }) {
  return (
    <section className={`${styles.card} ${styles.empty}`} aria-labelledby={id}>
      <SMIcon name={icon} size={48} color="#A8874A" />
      <h2 id={id} className={styles.h2}>
        {title}
      </h2>
      <p className={styles.emptyLead}>{lead}</p>
      <div className={styles.buttons}>{children}</div>
    </section>
  );
}

export function ShareButton({ href }: { href: string }) {
  return (
    <a className={`${o.btn} ${o.btnMain}`} href={href}>
      <SMIcon name="share" />
      Share your store
    </a>
  );
}

/** OS-customers-loading. */
export function CustomersLoading() {
  return (
    <>
      <Head title={W.title} lead={W.lead} />
      <section className={`${styles.card} ${styles.loading}`}>
        <p role="status" className={styles.loadingLine}>
          {W.loading}
        </p>
        <ul className={styles.bones} aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <li key={i} className={styles.bone}>
              <span />
              <span />
              <span />
              <span />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

export { styles };
