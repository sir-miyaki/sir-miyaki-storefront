// The parts of the owner's search results and alerts pages (TH-overview-search,
// TH-overview-alerts and their phone versions): the page head, a panel with
// its count and rows, the filter links. No server code here.
import type { ReactNode } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import type { ICON_NAMES } from "@/app/fonts";
import styles from "./ResultList.module.css";

export function ListHead({ kick, title, lead }: { kick: string; title: string; lead: string }) {
  return (
    <div className={styles.head}>
      <span className={styles.kick}>{kick}</span>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.lead}>{lead}</p>
    </div>
  );
}

/** A row's tag (TH-overview-search, TH-overview-search-more, TH-overview-search-tags): "solid" in the
 *  store's colour, "soft" on #E5DCCB, "line" with a border, "danger" on #8C2F23. */
export interface RowTag {
  label: string;
  icon?: (typeof ICON_NAMES)[number];
  tone: "solid" | "soft" | "line" | "danger";
}

const TAG_TONE: Record<RowTag["tone"], string> = { solid: styles.tagSolid, soft: styles.tagSoft, line: styles.tagLine, danger: styles.tagDanger };

export interface ListRow {
  key: string;
  icon: (typeof ICON_NAMES)[number];
  title: string;
  detail: string;
  href: string;
  tag?: RowTag;
  isNew?: boolean;
}

export function ListPanel({ id, title, rows, empty }: { id: string; title: string; rows: ListRow[]; empty?: string }) {
  return (
    <section className={styles.panel} aria-labelledby={id}>
      <div className={styles.panelHead}>
        <h2 id={id} className={styles.h2}>
          {title}
        </h2>
        <span className={styles.count}>{rows.length}</span>
      </div>
      {rows.length === 0 && empty ? (
        <p className={styles.empty}>{empty}</p>
      ) : (
        <ul className={styles.list}>
          {rows.map((row) => (
            <li key={row.key} className={styles.row}>
              <span className={styles.icon}>
                <SMIcon name={row.icon} />
              </span>
              <span className={styles.text}>
                <a href={row.href} className={styles.link}>
                  {row.title}
                </a>
                <span className={styles.detail}>{row.detail}</span>
              </span>
              {row.tag ? (
                <span className={`${styles.tag} ${TAG_TONE[row.tag.tone]}`}>
                  {row.tag.icon ? <SMIcon name={row.tag.icon} size={14} /> : null}
                  {row.tag.label}
                </span>
              ) : null}
              {row.isNew ? <span role="img" aria-label="New" className={styles.newDot} /> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function FilterLinks({ label, links }: { label: string; links: { href: string; text: string; on: boolean }[] }) {
  return (
    <div role="group" aria-label={label} className={styles.filters}>
      {links.map((l) => (
        <a key={l.href} href={l.href} aria-current={l.on ? "true" : undefined} className={l.on ? `${styles.filter} ${styles.filterOn}` : styles.filter}>
          {l.text}
        </a>
      ))}
    </div>
  );
}

export function Actions({ children }: { children: ReactNode }) {
  return <div className={styles.actions}>{children}</div>;
}

/** A panel with one line and no heading: the search before anything is typed
 *  (TH-overview-search-empty), and "Nothing new." with its bell
 *  (TH-overview-alerts-none). */
export function NoticePanel({ icon, text }: { icon?: (typeof ICON_NAMES)[number]; text: string }) {
  return (
    <section className={styles.panel}>
      {icon ? (
        <div className={styles.notice}>
          <span className={styles.icon}>
            <SMIcon name={icon} />
          </span>
          <span className={styles.noticeText}>{text}</span>
        </div>
      ) : (
        <p className={styles.hint}>{text}</p>
      )}
    </section>
  );
}

/** The search box on the page itself, for a phone, whose top bar has only a
 *  search button (an empty search). */
export function PageSearch({ action, label, maxLength, value }: { action: string; label: string; maxLength: number; value?: string }) {
  return (
    <form role="search" action={action} method="get" className={`${styles.searchForm} ${styles.phoneOnly}`}>
      <label className={styles.search}>
        <SMIcon name="search" />
        <input type="search" name="q" aria-label={label} placeholder={label} maxLength={maxLength} defaultValue={value} className={styles.searchInput} />
      </label>
    </form>
  );
}

export { styles as resultStyles };
