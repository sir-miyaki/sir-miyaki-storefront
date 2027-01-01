// The parts every Kgosi CRM page shares: its head, the Show chips, result
// panels and the note after an action. No server code here.
import type { ReactNode } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import type { ICON_NAMES } from "@/app/fonts";
import styles from "./crm.module.css";

type Icon = (typeof ICON_NAMES)[number];

export function CrmHead({ kick, title, lead, phoneLead, actions, titleClass }: { kick: string; title: string; lead?: string; phoneLead?: string | null; actions?: ReactNode; titleClass?: string }) {
  return (
    <div className={styles.head}>
      <div className={styles.headText}>
        <span className={styles.kick}>{kick}</span>
        <h1 className={titleClass ? `${styles.title} ${titleClass}` : styles.title}>{title}</h1>
        {lead && phoneLead === undefined ? <p className={styles.lead}>{lead}</p> : null}
        {lead && phoneLead !== undefined ? (
          <>
            <span className={styles.deskOnly}>
              <p className={styles.lead}>{lead}</p>
            </span>
            {phoneLead ? (
              <span className={styles.phoneOnly}>
                <p className={styles.lead}>{phoneLead}</p>
              </span>
            ) : null}
          </>
        ) : null}
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </div>
  );
}

export function Chips({ label, links }: { label: string; links: { href: string; text: string; on: boolean }[] }) {
  return (
    <div role="group" aria-label={label} className={styles.chips}>
      {links.map((l) => (
        <a key={l.href} href={l.href} aria-current={l.on ? "true" : undefined} className={l.on ? `${styles.chip} ${styles.chipOn}` : styles.chip}>
          {l.text}
        </a>
      ))}
    </div>
  );
}

export interface ResultRow {
  key: string;
  icon: Icon;
  title: string;
  body: string;
  tag?: ReactNode;
  action: { href: string; label: string };
  isNew?: boolean;
}

export function ResultPanel({ id, title, rows }: { id: string; title: string; rows: ResultRow[] }) {
  return (
    <section className={styles.panel} aria-labelledby={id}>
      <div className={styles.panelHead}>
        <h2 id={id} className={styles.h2}>
          {title} <span className={styles.count}>{rows.length}</span>
        </h2>
      </div>
      <ul className={styles.list}>
        {rows.map((r) => (
          <li key={r.key} className={r.isNew ? `${styles.row} ${styles.rowNew}` : styles.row}>
            {r.isNew ? <span role="img" aria-label="New" className={styles.newDot} /> : null}
            <span className={styles.rowIcon}>
              <SMIcon name={r.icon} size={24} />
            </span>
            <div className={styles.rowText}>
              <span className={styles.rowTitle}>{r.title}</span>
              <span className={styles.rowBody}>{r.body}</span>
            </div>
            {r.tag}
            <a className={styles.btn} href={r.action.href}>
              {r.action.label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Toast({ children }: { children: ReactNode }) {
  return (
    <div role="status" className={styles.toast}>
      <span className={styles.toastIcon}>
        <SMIcon name="check_circle" />
      </span>
      {children}
    </div>
  );
}

export { styles as crmStyles };
