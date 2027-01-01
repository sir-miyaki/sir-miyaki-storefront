// The Kgosi CRM audit log, piece by piece (CA-audit-full on the CRM redesign
// canvas with its loading, opened, nothing-found and older-entries-didn't-load
// states, and CA-audit-full-p for the phone). Every value is copied from those
// designs; the sizes that differ between phone and computer are in
// Crm.module.css. Read only: the page has no way to change an entry.
import Link from "next/link";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "./Crm.module.css";
import { SubmitSelect } from "./SubmitSelect";
import {
  AUDIT_CHIPS,
  AUDIT_RANGES,
  MAX_AUDIT_SEARCH,
  auditHref,
  countLine,
  emptyTitle,
  type AuditPage,
  type AuditParams,
  type AuditRow,
} from "@/lib/crm/audit-words";

export function AuditHead() {
  return (
    <div className={styles.head}>
      <span className={styles.kick}>Kgosi CRM</span>
      <h1 className={styles.title}>Audit log</h1>
      <p className={styles.line}>Every change made in the CRM: who, what, before and after, when and from where.</p>
    </div>
  );
}

/** Search, Person and Date: a plain GET form, so it works without scripts. */
export function AuditFilters({ p, people }: { p: AuditParams; people: { id: string; name: string }[] }) {
  return (
    <form role="search" action="/crm/audit" method="get" className={styles.filters}>
      {p.chip !== "all" ? <input type="hidden" name="type" value={p.chip} /> : null}
      <label className={`${styles.field} ${styles.fieldSmall} ${styles.grow2}`}>
        Search
        <input type="search" name="q" defaultValue={p.q} maxLength={MAX_AUDIT_SEARCH} placeholder="A store, a person or an action" className={styles.input} />
      </label>
      <label className={`${styles.field} ${styles.fieldSmall} ${styles.grow1}`}>
        Person
        <SubmitSelect name="person" defaultValue={p.person} className={styles.input}>
          <option value="">Everyone</option>
          {people.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </SubmitSelect>
      </label>
      <label className={`${styles.field} ${styles.fieldSmall} ${styles.grow1}`}>
        Date
        <SubmitSelect name="range" defaultValue={p.range} className={styles.input}>
          {AUDIT_RANGES.map((r) => (
            <option key={r.key} value={r.key}>
              {r.label}
            </option>
          ))}
        </SubmitSelect>
      </label>
      {/* Not drawn: with no scripts, Person and Date apply when this is pressed. */}
      <noscript>
        <button type="submit" className={`${styles.btn} ${styles.quiet}`}>
          Show
        </button>
      </noscript>
    </form>
  );
}

export function AuditChips({ p }: { p: AuditParams }) {
  return (
    <div role="group" aria-label="Type of action" className={styles.chipsWrap}>
      {AUDIT_CHIPS.map((c) => {
        const on = c.key === p.chip;
        return (
          <a
            key={c.key}
            href={auditHref(p, { chip: c.key, pages: 1 })}
            className={on ? `${styles.chip} ${styles.chipLight} ${styles.chipOn}` : `${styles.chip} ${styles.chipLight}`}
            aria-current={on ? "true" : undefined}
          >
            {c.label}
          </a>
        );
      })}
    </div>
  );
}

function Change({ row }: { row: AuditRow }) {
  if (!row.before && !row.after) return null;
  return (
    <>
      {row.before ? (
        <>
          <span className={styles.was}>{row.before}</span>{" "}
          <SMIcon name="arrow_forward" style={{ fontSize: 16, verticalAlign: -3 }} />{" "}
        </>
      ) : null}
      <span className={styles.strong}>{row.after}</span>
    </>
  );
}

function openHref(p: AuditParams, id: string): string {
  const base = auditHref(p);
  return `${base}${base.includes("?") ? "&" : "?"}entry=${id}`;
}

export function AuditList({ page, p }: { page: AuditPage; p: AuditParams }) {
  return (
    <>
      <section className={`${styles.panel} ${styles.tableWrap}`}>
        <div className={styles.scroll}>
          <table className={styles.t} style={{ minWidth: 1040 }}>
            <thead>
              <tr>
                <th scope="col">When (SAST)</th>
                <th scope="col">Who</th>
                <th scope="col">Action</th>
                <th scope="col">Item</th>
                <th scope="col">Before and after</th>
                <th scope="col">Device and area</th>
              </tr>
            </thead>
            <tbody>
              {page.rows.map((r) => (
                <tr key={r.id}>
                  <td className={styles.mono}>{r.when}</td>
                  <td>
                    <span className={styles.strong}>{r.who}</span>
                    <br />
                    <span style={{ fontSize: 12 }}>{r.role}</span>
                  </td>
                  <td>
                    <a className={styles.rowLink} href={openHref(p, r.id)}>
                      {r.action}
                    </a>
                  </td>
                  <td>{r.item}</td>
                  <td style={{ fontSize: 13 }}>
                    <Change row={r} />
                  </td>
                  <td style={{ fontSize: 12 }}>
                    {r.device}
                    <br />
                    {r.area}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <ul className={styles.cards}>
        {page.rows.map((r) => (
          <li key={r.id} className={`${styles.card} ${styles.cardTight}`}>
            <a className={styles.rowLink} href={openHref(p, r.id)} style={{ fontWeight: 600 }}>
              {r.action}
            </a>
            <span style={{ fontSize: 14, color: "#1E2A24" }}>{r.item}</span>
            {r.before || r.after ? (
              <span style={{ fontSize: 13 }}>
                <Change row={r} />
              </span>
            ) : null}
            <span style={{ fontSize: 12, color: "#3A4740" }}>
              {r.who} · {r.role} · {r.when}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** CA-audit-full-empty. */
export function AuditEmpty({ p }: { p: AuditParams }) {
  return (
    <div className={styles.auditEmpty}>
      <SMIcon name="history" style={{ fontSize: 32, color: "#1F4D3A" }} />
      <h3 className={styles.auditEmptyTitle}>{emptyTitle(p.chip, p.range)}</h3>
      <p style={{ margin: 0, fontSize: 15 }}>Try a longer date range, or pick All to see every action.</p>
      <a className={`${styles.btn} ${styles.solid}`} href={auditHref(p, { chip: "all", pages: 1 })}>
        Show all actions
      </a>
    </div>
  );
}

/** CA-audit-full-load. */
export function AuditLoading() {
  return (
    <div role="status" className={styles.auditSkel}>
      <span style={{ fontSize: 14 }}>Loading the audit log…</span>
      {["100%", "92%", "96%", "88%", "94%"].map((w) => (
        <span key={w} className={styles.skel} style={{ width: w }} />
      ))}
    </div>
  );
}

/** CA-audit-full-error: the older entries didn't load; the ones shown stay. */
export function AuditError({ retryHref }: { retryHref: string }) {
  return (
    <div role="alert" className={styles.alert}>
      <SMIcon name="error" />
      <div className={styles.alertText}>
        <span className={styles.alertTitle}>Older entries didn&apos;t load</span>
        <span className={styles.alertLine}>Kgosi couldn&apos;t reach the audit log just now. The entries above are safe. Try again in a minute.</span>
      </div>
      <a className={`${styles.btn} ${styles.light}`} href={retryHref}>
        Try again
      </a>
    </div>
  );
}

export function OlderButton({ href }: { href: string }) {
  return (
    <div className={styles.center}>
      <Link className={`${styles.btn} ${styles.outline}`} href={href} style={{ alignSelf: "center" }}>
        Show older entries
      </Link>
    </div>
  );
}

export function AuditCount({ total, p }: { total: number; p: AuditParams }) {
  return <p style={{ margin: 0, fontSize: 14 }}>{countLine(total, p.range)}</p>;
}

/** CA-audit-full-open: every detail of one entry, in a panel. */
export function AuditEntry({ row, closeHref }: { row: AuditRow; closeHref: string }) {
  const details: [string, string][] = [
    ["Who", `${row.who}, ${row.role}`],
    ["Action", row.action],
    ["Item", row.item],
    ["Before", row.before || "—"],
    ["After", row.after || "—"],
    ["When", `${row.when} SAST`],
    ["Device", row.device],
    ["Area", row.area],
    ["Entry", row.ref],
  ];
  if (row.note) details.push(["Note", row.note]);
  return (
    <div className={styles.overlay}>
      <a href={closeHref} aria-hidden="true" tabIndex={-1} className={styles.scrim} />
      <div role="dialog" aria-modal="true" aria-label={`Audit entry: ${row.action}`} className={`${styles.drawer} ${styles.drawerNarrow}`}>
        <div className={styles.drawerHead}>
          <div className={styles.drawerText}>
            <span className={styles.kick}>Audit entry</span>
            <span className={styles.drawerTitle}>{row.action}</span>
            <span className={styles.drawerSub}>
              {row.item} · {row.when}
            </span>
          </div>
          <a href={closeHref} aria-label="Close preview" className={styles.close}>
            <SMIcon name="close" />
          </a>
        </div>
        <div className={styles.drawerBody}>
          <div className={styles.detailBody}>
            <dl className={styles.dl}>
              {details.map(([k, v]) => (
                <div key={k} className={styles.dlRow}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <p className={styles.locked}>This entry is locked. Nobody, including admins, can change or delete it.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
