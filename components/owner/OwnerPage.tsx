// The owner dashboard's page head and panel, as the new owner screens draw
// them (OS-share, OS-more and their phone versions). See OwnerPage.module.css.
import type { ReactNode } from "react";
import styles from "./OwnerPage.module.css";

export function PageHead({ kick, title, lead, actions }: { kick: string; title: string; lead?: string; actions?: ReactNode }) {
  return (
    <div className={styles.headRow}>
      <div className={styles.head}>
        <span className={styles.kick}>{kick}</span>
        <h1 className={styles.title}>{title}</h1>
        {lead ? <p className={styles.lead}>{lead}</p> : null}
      </div>
      <div className={styles.actions}>{actions}</div>
    </div>
  );
}

export function Panel({ title, lead, labelledBy, children }: { title: string; lead?: string; labelledBy: string; children: ReactNode }) {
  return (
    <section className={styles.panel} aria-labelledby={labelledBy}>
      <div className={styles.panelHead}>
        <h2 id={labelledBy} className={styles.h2}>
          {title}
        </h2>
        {lead ? <p className={styles.panelLead}>{lead}</p> : null}
      </div>
      {children}
    </section>
  );
}

export { styles as ownerStyles };
