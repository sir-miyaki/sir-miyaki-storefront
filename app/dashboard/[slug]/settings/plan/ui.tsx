// The Plan tab's pieces, each copied from the approved designs (FP-billing,
// FP-empty, FP-loading, FP-error, FP-sent and their phone versions).
import type { CSSProperties, ReactNode } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import type { PaymentRow, PlanFailed, PlanSummary } from "@/lib/dashboard/plan-tab";
import styles from "./PlanTab.module.css";

const serif = "var(--font-display)";
const mono = "var(--font-mono)";
const sans = "var(--font-sans)";

export const kick: CSSProperties = { fontFamily: mono, fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", color: "#3A4740" };
export const btn: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  minHeight: 44,
  padding: "0 16px",
  borderRadius: 2,
  font: `500 14px ${sans}`,
  textDecoration: "none",
  cursor: "pointer",
  boxSizing: "border-box",
};
export const quietBtn: CSSProperties = { ...btn, background: "transparent", color: "#1E2A24", border: "1px solid #CBBC9E" };
/** The Invoice and Receipt buttons on each payment (the design's .dpbtn). */
export const docBtn: CSSProperties = { ...btn, background: "#F3EEE4", color: "#1E2A24", border: "1px solid #CBBC9E" };
const card: CSSProperties = { background: "#F3EEE4", border: "1px solid #DDD2BE", borderRadius: 2 };
const h2: CSSProperties = { margin: 0, font: `400 26px/1.1 ${serif}`, color: "#1E2A24" };
const tag: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  padding: "3px 8px",
  borderRadius: 2,
  font: `500 12px ${sans}`,
  whiteSpace: "nowrap",
  background: "var(--frame-primary)",
  color: "var(--frame-text)",
};

/** A Settings tab's head: "Settings" over the tab's name (FP-*, TH-look). */
export function PageHead({ title }: { title: string }) {
  return (
    <div className={styles.headRow}>
      <div className={styles.headText}>
        <span style={{ ...kick, color: "var(--frame-primary)" }}>Settings</span>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.headLine} />
      </div>
      <div className={styles.headActions} />
    </div>
  );
}

export function PlanCard({ summary, changeHref }: { summary: PlanSummary; changeHref: string }) {
  return (
    <section style={{ ...card, padding: 24, display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <h2 style={h2}>{summary.heading}</h2>
      </div>
      <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "auto 1fr", gap: "8px 16px", fontSize: 14 }}>
        {summary.rows.map((r) => (
          <Row key={r.label} label={r.label}>
            {r.mono ? <span style={{ fontFamily: mono, color: "#1E2A24" }}>{r.value}</span> : r.value}
          </Row>
        ))}
      </dl>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <a style={quietBtn} href={changeHref}>
          Change plan
        </a>
      </div>
    </section>
  );
}

/** OS-plan-failed (computer and phone): the red alert with "Update card
 *  on PayFast", then the plan card with its tries and the hold line. */
export function PlanFailedCard({ failed, payHref }: { failed: PlanFailed; payHref: string }) {
  return (
    <>
      <div role="alert" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-start", padding: 16, background: "#8C2F23", color: "#F3EEE4", borderRadius: 2 }}>
        <SMIcon name="error" />
        <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 220px" }}>
          <span style={{ fontWeight: 600, fontSize: 15 }}>{failed.title}</span>
          <span style={{ fontSize: 14, lineHeight: 1.5 }}>{failed.text}</span>
        </div>
        <a style={{ ...btn, background: "#1F4D3A", color: "#F3EEE4", border: "1px solid #1F4D3A" }} href={payHref}>
          Update card on PayFast
        </a>
      </div>
      <section style={{ ...card, padding: 24, display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <h2 style={h2}>{failed.heading}</h2>
        </div>
        <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "auto 1fr", gap: "8px 16px", fontSize: 14 }}>
          {failed.rows.map((r) => (
            <Row key={r.label} label={r.label}>
              {r.mono ? <span style={{ fontFamily: mono }}>{r.value}</span> : r.value}
            </Row>
          ))}
        </dl>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{failed.holdLine}</p>
      </section>
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd style={{ margin: 0, color: "#1E2A24" }}>{children}</dd>
    </>
  );
}

/** "Payments to Kgosi", with its line under it except in the free trial. */
export function PaymentsHeading({ intro }: { intro: boolean }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <h2 style={h2}>Payments to Kgosi</h2>
      {intro ? (
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
          Every plan payment, with its invoice and receipt. You keep 100% of your sales, so only the plan shows here.
        </p>
      ) : null}
    </div>
  );
}

/** FP-loading. */
export function PaymentsLoading() {
  const bone = (width: string, height: number) => (
    <span aria-hidden="true" style={{ display: "block", width, height, background: "#E5DCCB", borderRadius: 2 }} />
  );
  return (
    <>
      <PaymentsHeading intro />
      <section role="status" aria-label="Loading your payments" style={{ ...card, padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
        <span style={{ fontSize: 14 }}>Loading your payments…</span>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ display: "flex", gap: 16, alignItems: "center" }}>
            {bone("18%", 14)}
            {bone("34%", 14)}
            {bone("14%", 14)}
            {bone("20%", 32)}
          </div>
        ))}
      </section>
    </>
  );
}

/** FP-error. */
export function PaymentsError({ retryHref }: { retryHref: string }) {
  return (
    <>
      <PaymentsHeading intro />
      <div role="alert" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-start", padding: 16, background: "#8C2F23", color: "#F3EEE4", borderRadius: 2 }}>
        <SMIcon name="error" />
        <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 220px" }}>
          <span style={{ fontWeight: 600, fontSize: 15 }}>Your payments didn&apos;t load</span>
          <span style={{ fontSize: 14, lineHeight: 1.5 }}>Kgosi couldn&apos;t reach PayFast just now. Your plan is fine. Try again in a minute.</span>
        </div>
        <a style={{ ...btn, background: "var(--frame-primary)", color: "var(--frame-text)", border: "1px solid var(--frame-primary)" }} href={retryHref}>
          Try again
        </a>
      </div>
    </>
  );
}

/** FP-empty: nothing charged during the free trial. FP-paying-empty
 *  (`waiting`): a paying plan whose first payment PayFast hasn't confirmed. */
export function PaymentsEmpty({ firstPayment, waiting = false }: { firstPayment: string; waiting?: boolean }) {
  return (
    <>
      <PaymentsHeading intro={false} />
      <section style={{ ...card, padding: "48px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 14, textAlign: "center" }}>
        <SMIcon name="receipt_long" size={48} style={{ color: "#A8874A" }} />
        <h2 style={h2}>No payments yet</h2>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, maxWidth: 440 }}>
          {waiting
            ? "PayFast hasn’t confirmed your first payment yet. Once it does, its invoice and receipt show here and come to your email."
            : `Nothing has been charged during your free trial. After your first payment on ${firstPayment}, its invoice and receipt show here and come to your email.`}
        </p>
      </section>
    </>
  );
}

/** What an Invoice or Receipt button opens: the document's address, the
 *  drawer's heading and its two buttons. */
export interface DocTarget {
  href: string;
  /** "email" is the order page's email preview (FI-emailed). */
  kind: "invoice" | "receipt" | "email";
  title: string;
  subtitle: string;
  pdfHref: string;
  email?: () => Promise<void>;
  /** The drawer's own buttons (the order page's); null for none. */
  foot?: ReactNode;
}

/** The Invoice and Receipt buttons: links that open the drawer. */
export type DocLink = (props: DocTarget & { children: ReactNode }) => ReactNode;

function DocButtons({ row, docFor, Link }: { row: PaymentRow; docFor: (row: PaymentRow, kind: "invoice" | "receipt") => DocTarget; Link: DocLink }) {
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <Link {...docFor(row, "invoice")}>
        <SMIcon name="description" size={18} />
        Invoice
      </Link>
      <Link {...docFor(row, "receipt")}>
        <SMIcon name="receipt_long" size={18} />
        Receipt
      </Link>
    </div>
  );
}

/** FP-billing: the table on a computer, a card per payment on a phone. */
export function PaymentsList({
  rows,
  docFor,
  Link,
}: {
  rows: PaymentRow[];
  docFor: (row: PaymentRow, kind: "invoice" | "receipt") => DocTarget;
  Link: DocLink;
}) {
  return (
    <>
      <PaymentsHeading intro />
      <section className={styles.table} style={card}>
        <div style={{ overflowX: "auto" }}>
          <table className={styles.t}>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">What</th>
                <th scope="col" style={{ textAlign: "right" }}>
                  Amount
                </th>
                <th scope="col">Status</th>
                <th scope="col">Invoice and receipt</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.number}>
                  <td>{r.date}</td>
                  <td style={{ color: "#1E2A24" }}>{r.what}</td>
                  <td style={{ textAlign: "right", fontFamily: mono, color: "#1E2A24" }}>{r.amount}</td>
                  <td>
                    <span style={tag}>Paid</span>
                  </td>
                  <td>
                    <DocButtons row={r} docFor={docFor} Link={Link} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <ul className={styles.cards}>
        {rows.map((r) => (
          <li key={r.number} style={{ ...card, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#1E2A24", fontWeight: 600 }}>{r.what}</span>
              <span style={tag}>Paid</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
              <span>{r.date}</span>
              <span style={{ fontFamily: mono, color: "#1E2A24" }}>{r.amount}</span>
            </div>
            <DocButtons row={r} docFor={docFor} Link={Link} />
          </li>
        ))}
      </ul>
    </>
  );
}
