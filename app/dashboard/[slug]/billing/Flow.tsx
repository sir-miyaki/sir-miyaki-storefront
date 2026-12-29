// The cancel and refund steps on /dashboard/<slug>/billing, each copied from
// its approved design (FH-start, FH-reason, FH-confirm, FH-done, FH-refund,
// FH-refund-none, FH-refund-sent, phone and computer: the same blocks, in the frame's phone
// or computer layout). Server components; the forms post to server actions.
import type { CSSProperties, ReactNode } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import { ActionForm } from "@/components/platform/serverForm";
import { CANCEL_REASONS, NOTE_MAX, type RefundOption } from "@/lib/dashboard/cancel-refund";
import { btn, quietBtn } from "../settings/plan/ui";
import styles from "./Flow.module.css";

const serif = "var(--font-display)";
const sans = "var(--font-sans)";

const card: CSSProperties = { background: "#F3EEE4", border: "1px solid #DDD2BE", borderRadius: 2, padding: 24, display: "flex", flexDirection: "column", gap: 18 };
const h2: CSSProperties = { margin: 0, font: `400 26px/1.1 ${serif}`, color: "#1E2A24" };
const intro: CSSProperties = { margin: 0, fontSize: 14, lineHeight: 1.5 };
const primaryBtn: CSSProperties = { ...btn, background: "var(--frame-primary)", color: "var(--frame-text)", border: "1px solid var(--frame-primary)" };
const dangerBtn: CSSProperties = { ...btn, background: "#8C2F23", color: "#F3EEE4", border: "1px solid #8C2F23" };
const field: CSSProperties = { display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 500, color: "#1E2A24" };
const textarea: CSSProperties = {
  border: "1px solid #CBBC9E",
  borderRadius: 2,
  background: "#F3EEE4",
  font: `15px ${sans}`,
  color: "#1E2A24",
  boxSizing: "border-box",
  width: "100%",
  padding: "10px 12px",
  minHeight: 96,
  resize: "vertical",
  lineHeight: 1.5,
};

/** The "← Plan" or "← Cancel" link above a step. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 14, minHeight: 44 }}>
      <SMIcon name="arrow_back" />
      {children}
    </a>
  );
}

function Head({ title, line }: { title: string; line?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <h2 style={h2}>{title}</h2>
      {line ? <p style={intro}>{line}</p> : null}
    </div>
  );
}

/** The green note at the top of FH-done and FH-refund-sent. */
function Done({ title, text }: { title: string; text: string }) {
  return (
    <div role="status" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-start", padding: 16, background: "var(--frame-primary)", color: "var(--frame-text)", borderRadius: 2 }}>
      <SMIcon name="check_circle" />
      <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 220px" }}>
        <span style={{ fontWeight: 600, fontSize: 15 }}>{title}</span>
        <span style={{ fontSize: 14, lineHeight: 1.5 }}>{text}</span>
      </div>
    </div>
  );
}

function Option({ name, value, checked, label, detail }: { name: string; value: string; checked?: boolean; label: string; detail?: string }) {
  return (
    <label className={styles.option}>
      <input type="radio" name={name} value={value} defaultChecked={checked} className={styles.hidden} />
      <span className={styles.off}>
        <SMIcon name="radio_button_unchecked" style={{ color: "var(--frame-primary)" }} />
      </span>
      <span className={styles.on}>
        <SMIcon name="radio_button_checked" fill style={{ color: "var(--frame-primary)" }} />
      </span>
      <span className={styles.body}>
        <span className={styles.name}>{label}</span>
        {detail ? <span className={styles.detail}>{detail}</span> : null}
      </span>
    </label>
  );
}

/** FH-start. */
export function CancelStart({ nextHref, keepHref }: { nextHref: string; keepHref: string }) {
  return (
    <section style={card}>
      <Head title="Cancel your plan" />
      <ul style={{ margin: 0, paddingLeft: 20, fontSize: 15, lineHeight: 1.8, color: "#1E2A24" }}>
        <li>You won&apos;t be charged again.</li>
        <li>Your store stays open until the end of the month you paid for.</li>
        <li>After that it goes on hold. Shoppers can&apos;t see it, and nothing is deleted.</li>
        <li>You can come back and reopen it at any time.</li>
      </ul>
      <div className={styles.actions}>
        <a style={quietBtn} href={nextHref}>
          Continue to cancel
        </a>
        <a style={primaryBtn} href={keepHref}>
          Keep my plan
        </a>
      </div>
    </section>
  );
}

/** FH-reason: optional, so Continue works with nothing picked. */
export function CancelReason({ action, keepHref }: { action: (form: FormData) => Promise<unknown>; keepHref: string }) {
  return (
    <ActionForm action={action} style={card}>
      <Head title="Why are you leaving?" line="Optional. It helps us improve Kgosi." />
      {CANCEL_REASONS.map(([code, label]) => (
        <Option key={code} name="reason" value={code} label={label} />
      ))}
      <label style={field}>
        Anything else?
        <textarea name="note" rows={4} maxLength={NOTE_MAX} style={textarea} />
      </label>
      <div className={styles.actions}>
        <button type="submit" style={quietBtn}>
          Continue
        </button>
        <a style={primaryBtn} href={keepHref}>
          Keep my plan
        </a>
      </div>
    </ActionForm>
  );
}

/** FH-confirm: the dialog over the Plan page. */
export function CancelConfirm({
  heading,
  line,
  action,
  keepHref,
}: {
  heading: string;
  line: string;
  action: (form: FormData) => Promise<unknown>;
  keepHref: string;
}) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 20,
        background: "rgba(30,42,36,.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        boxSizing: "border-box",
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        style={{
          background: "#F3EEE4",
          border: "1px solid #DDD2BE",
          borderRadius: 2,
          width: 520,
          maxWidth: "100%",
          maxHeight: "calc(100% - 32px)",
          overflow: "auto",
          padding: 24,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          gap: 18,
          boxShadow: "0 16px 48px rgba(30,42,36,.3)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
          <h2 style={h2}>{heading}</h2>
          <a href={keepHref} aria-label="Close" style={{ color: "#1E2A24", minWidth: 44, minHeight: 44, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <SMIcon name="close" />
          </a>
        </div>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>{line}</p>
        <ActionForm action={action} className={styles.actions}>
          <button type="submit" style={dangerBtn}>
            Cancel my plan
          </button>
          <a style={quietBtn} href={keepHref}>
            Keep my plan
          </a>
        </ActionForm>
      </div>
    </div>
  );
}

/** The "Paid in the last 30 days?" box (FH-done, FP-billing). */
export function RefundBox({ href }: { href: string }) {
  return (
    <section style={card}>
      <Head title="Paid in the last 30 days?" />
      <p style={intro}>You can ask for a refund of a plan charge within 30 days of paying it.</p>
      <div className={styles.actions}>
        <a style={quietBtn} href={href}>
          Ask for a refund
        </a>
      </div>
    </section>
  );
}

/** FH-done. `note` is a stand-in line for states the design doesn't draw. */
export function CancelDone({ text, reopenHref, refundHref, note }: { text: string; reopenHref: string; refundHref: string | null; note?: string }) {
  return (
    <>
      <Done title="Your plan is cancelled" text={text} />
      {note ? <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{note}</p> : null}
      <section style={card}>
        <Head title="Changed your mind?" />
        <p style={{ margin: 0, fontSize: 14 }}>You can reopen your store with the same products and orders at any time.</p>
        <div className={styles.actions}>
          <a style={primaryBtn} href={reopenHref}>
            Reopen my store
          </a>
        </div>
      </section>
      {refundHref ? <RefundBox href={refundHref} /> : null}
    </>
  );
}

/** FH-refund: the payments that can still be refunded, the newest picked. */
export function RefundForm({ options, action, cancelHref }: { options: RefundOption[]; action: (form: FormData) => Promise<unknown>; cancelHref: string }) {
  return (
    <ActionForm action={action} style={card}>
      <Head title="Ask for a refund" line="For a plan charge in the last 30 days." />
      {options.map((o, i) => (
        <Option key={o.number} name="payment" value={String(o.number)} checked={i === 0} label={o.label} detail={o.detail} />
      ))}
      <label style={field}>
        Why are you asking?
        <textarea name="reason" rows={4} maxLength={NOTE_MAX} style={textarea} />
      </label>
      <div className={styles.actions}>
        <button type="submit" style={primaryBtn}>
          Send request
        </button>
        <a style={quietBtn} href={cancelHref}>
          Cancel
        </a>
      </div>
    </ActionForm>
  );
}

/** FH-refund-none: no plan charge left to refund. */
export function RefundNone({ backHref }: { backHref: string }) {
  return (
    <section style={card}>
      <Head title="Ask for a refund" line="For a plan charge in the last 30 days." />
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "32px 16px", textAlign: "center" }}>
        <SMIcon name="receipt_long" size={48} color="#A8874A" />
        <h3 style={{ margin: 0, font: `400 22px/1.1 ${serif}`, color: "#1E2A24" }}>Nothing to refund</h3>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, maxWidth: 420 }}>You haven’t paid for a plan in the last 30 days, or those payments are already refunded.</p>
      </div>
      <div className={styles.actions}>
        <a style={quietBtn} href={backHref}>
          Back to plan
        </a>
      </div>
    </section>
  );
}

/** FH-refund-sent. */
export function RefundSent({ backHref }: { backHref: string }) {
  return (
    <>
      <Done title="Refund request sent" text="Kgosi replies by email within 2 working days. Approved refunds go back to your card through PayFast." />
      <div className={styles.actions}>
        <a style={quietBtn} href={backHref}>
          Back to plan
        </a>
      </div>
    </>
  );
}
