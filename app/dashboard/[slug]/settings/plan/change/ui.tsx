// The plan change screens' pieces, each copied value by value from the
// approved designs FG-plan, FG-pick, FG-confirm and FG-done (main canvas,
// approved 28 Dec 2026), phone and computer. Server components: the plan
// pick is a plain form, so it works without scripts.
import type { CSSProperties, ReactNode } from "react";
import { ActionForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import type { PickOption } from "@/lib/plan-change-words";
import { btn, quietBtn } from "../ui";
import styles from "./change.module.css";

const serif = "var(--font-display)";
const mono = "var(--font-mono)";

export const primaryBtn: CSSProperties = { ...btn, background: "var(--frame-primary)", color: "var(--frame-text)", border: "1px solid var(--frame-primary)" };
const card: CSSProperties = { background: "#F3EEE4", border: "1px solid #DDD2BE", borderRadius: 2, padding: 24, display: "flex", flexDirection: "column", gap: 18 };
const h2: CSSProperties = { margin: 0, font: `400 26px/1.1 ${serif}`, color: "#1E2A24" };
const line: CSSProperties = { margin: 0, fontSize: 14, lineHeight: 1.5 };
const actions: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" };

/** FG-plan's plan card (FG-confirm draws it under its dialog). */
export function ChangePlanCard(props: {
  heading: string;
  line: string;
  rows: { label: string; value: string }[];
  pickHref: string;
  cancelHref: string;
}) {
  return (
    <section style={card}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <h2 style={h2}>{props.heading}</h2>
        <p style={line}>{props.line}</p>
      </div>
      <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "auto 1fr", gap: "10px 16px", fontSize: 14 }}>
        {props.rows.map((r) => (
          <Row key={r.label} label={r.label} value={r.value} />
        ))}
      </dl>
      <div style={actions}>
        <a style={primaryBtn} href={props.pickHref}>
          Change plan
        </a>
        <a style={quietBtn} href={props.cancelHref}>
          Cancel plan
        </a>
      </div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt>{label}</dt>
      <dd style={{ margin: 0, color: "#1E2A24" }}>{value}</dd>
    </>
  );
}

/** FG-plan's Receipts card (free trial). */
export function ReceiptsCard({ text }: { text: string }) {
  return (
    <section style={card}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <h2 style={h2}>Receipts</h2>
      </div>
      <p style={{ margin: 0, fontSize: 14 }}>{text}</p>
    </section>
  );
}

/** FG-pick's "← Plan" link back to FG-plan. */
export function BackLink({ href }: { href: string }) {
  return (
    <a href={href} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 14, minHeight: 44, alignSelf: "flex-start", color: "var(--frame-primary)" }}>
      <SMIcon name="arrow_back" />
      Plan
    </a>
  );
}

/** FG-pick: the plans as radio cards. The ticked card gets the 2px border and
 *  the filled icon by CSS, so the form needs no script. */
export function PickForm(props: { action: string; options: PickOption[]; picked: string; cancelHref: string; hidden?: ReactNode }) {
  return (
    <form action={props.action} method="get" style={{ display: "contents" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <h2 style={h2}>Pick a plan</h2>
        <p style={line}>You can change again at any time.</p>
      </div>
      {props.options.map((o) => (
        <PickCard key={o.id} value={o.id} name={o.name} price={o.price} note={o.note} disabled={!o.open} checked={o.id === props.picked} />
      ))}
      <div style={actions}>
        <button type="submit" style={primaryBtn}>
          Continue
        </button>
        <a style={quietBtn} href={props.cancelHref}>
          Cancel
        </a>
      </div>
    </form>
  );
}

function PickCard(props: { value: string; name: string; price: string | null; note: string | null; disabled: boolean; checked: boolean }) {
  return (
    <label className={props.disabled ? `${styles.pick} ${styles.off}` : styles.pick}>
      <input className={styles.radio} type="radio" name="plan" value={props.value} defaultChecked={props.checked} disabled={props.disabled} />
      <span className={styles.on} aria-hidden="true">
        <SMIcon name="radio_button_checked" fill style={{ color: "var(--frame-primary)" }} />
      </span>
      <span className={styles.offIcon} aria-hidden="true">
        <SMIcon name="radio_button_unchecked" style={{ color: "var(--frame-primary)" }} />
      </span>
      <span style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1, minWidth: 0 }}>
        <span style={{ display: "flex", gap: 12, fontSize: 15, fontWeight: 500, color: "#1E2A24" }}>
          {props.name}
          {props.price ? <span style={{ marginLeft: "auto", font: `500 14px ${mono}`, color: "#1E2A24", whiteSpace: "nowrap" }}>{props.price}</span> : null}
        </span>
        {props.note ? <span style={{ fontSize: 13, color: "#3A4740", lineHeight: 1.45 }}>{props.note}</span> : null}
      </span>
    </label>
  );
}

/** FG-confirm's dialog over FG-plan. */
export function ConfirmDialog(props: {
  title: string;
  body: string;
  lose: { heading: string; text: string } | null;
  move: string;
  keep: string;
  closeHref: string;
  action: (form: FormData) => Promise<unknown>;
  plan: string;
  /** FG-confirm-error: PayFast refused or the change failed. */
  error?: { heading: string; text: string } | null;
}) {
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 20, background: "rgba(30,42,36,.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, boxSizing: "border-box" }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={props.title}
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
          <h2 style={h2}>{props.title}</h2>
          <a href={props.closeHref} aria-label="Close" style={{ color: "#1E2A24", minWidth: 44, minHeight: 44, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <SMIcon name="close" />
          </a>
        </div>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>{props.body}</p>
        {props.lose ? (
          <div role="status" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-start", padding: 16, background: "#E5DCCB", color: "#1E2A24", borderRadius: 2 }}>
            <SMIcon name="info" />
            <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 220px" }}>
              <span style={{ fontWeight: 600, fontSize: 15 }}>{props.lose.heading}</span>
              <span style={{ fontSize: 14, lineHeight: 1.5 }}>{props.lose.text}</span>
            </div>
          </div>
        ) : null}
        {props.error ? (
          <div role="alert" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-start", padding: 16, background: "#8C2F23", color: "#F3EEE4", borderRadius: 2 }}>
            <SMIcon name="error" />
            <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 220px" }}>
              <span style={{ fontWeight: 600, fontSize: 15 }}>{props.error.heading}</span>
              <span style={{ fontSize: 14, lineHeight: 1.5 }}>{props.error.text}</span>
            </div>
          </div>
        ) : null}
        <ActionForm action={props.action} style={actions}>
          <input type="hidden" name="plan" value={props.plan} />
          <button type="submit" style={primaryBtn}>
            {props.move}
          </button>
          <a style={quietBtn} href={props.closeHref}>
            {props.keep}
          </a>
        </ActionForm>
      </div>
    </div>
  );
}

/** FG-plan-waiting's note: a change waits for its day or its payment, with
 *  "Keep Middle instead" to take it back. */
export function WaitingNote(props: { title: string; text: string; keep: string; action: (form: FormData) => Promise<unknown> }) {
  return (
    <div role="status" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-start", padding: 16, background: "#E5DCCB", color: "#1E2A24", borderRadius: 2 }}>
      <SMIcon name="schedule" />
      <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 220px" }}>
        <span style={{ fontWeight: 600, fontSize: 15 }}>{props.title}</span>
        <span style={{ fontSize: 14, lineHeight: 1.5 }}>{props.text}</span>
      </div>
      <ActionForm action={props.action} style={{ display: "contents" }}>
        <button type="submit" style={{ ...btn, background: "transparent", color: "#1E2A24", border: "1px solid #1E2A24" }}>
          {props.keep}
        </button>
      </ActionForm>
    </div>
  );
}

/** FG-done's note. */
export function DoneNote({ title, text }: { title: string; text: string }) {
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

/** FG-done's plan card: the new plan, with both buttons quiet. */
export function DoneCard(props: { heading: string; line: string; pickHref: string; cancelHref: string }) {
  return (
    <section style={card}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <h2 style={h2}>{props.heading}</h2>
        <p style={line}>{props.line}</p>
      </div>
      <div style={actions}>
        <a style={quietBtn} href={props.pickHref}>
          Change plan
        </a>
        <a style={quietBtn} href={props.cancelHref}>
          Cancel plan
        </a>
      </div>
    </section>
  );
}
