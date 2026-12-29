"use client";
// The pieces of Settings > Store details and Delivery, copied from the
// approved designs (OS-details-full, OS-details-saved, OS-details-error,
// OS-details-error-name, OS-delivery, OS-delivery-saved and OS-delivery-error, phone and computer). A failed Save keeps what was typed and marks the field
// (OS-details-error), and a saved one comes back with ?saved=1 and shows the note (OS-details-saved).
import { type ReactNode } from "react";
import { useServerForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import { ownerStyles } from "@/components/owner/OwnerPage";
import type { FormState } from "@/lib/dashboard/forms";
import { Toast } from "../plan/Toast";
import styles from "./Details.module.css";

export function Head({ title, line }: { title: string; line: string }) {
  return (
    <div className={styles.head}>
      <span className={styles.kick}>Settings</span>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.line}>{line}</p>
    </div>
  );
}

type Action = (prev: FormState, form: FormData) => Promise<FormState>;

export function SettingsForm({
  action,
  cancelHref,
  savedNote,
  showSaved = false,
  submitLabel = "Save",
  children,
}: {
  action: Action;
  /** Left out where the design draws no Cancel (OS-delivery). */
  cancelHref?: string;
  /** "Save delivery" on Delivery (OS-delivery). */
  submitLabel?: string;
  /** The note after a save, where one is drawn ("Store details saved"). */
  savedNote?: string;
  /** True when the page came back from a good save (?saved=1). */
  showSaved?: boolean;
  children: (state: FormState) => ReactNode;
}) {
  const { state, pending, formProps } = useServerForm(action, {});
  return (
    <form {...formProps} className={styles.form} noValidate>
      {children(state)}
      <div className={styles.actions}>
        <button type="submit" disabled={pending} className={`${ownerStyles.btn} ${ownerStyles.btnMain}`}>
          {submitLabel}
        </button>
        {cancelHref ? (
          <a href={cancelHref} className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`}>
            Cancel
          </a>
        ) : null}
      </div>
      {showSaved && state.ok !== false && savedNote ? <Toast>{savedNote}</Toast> : null}
    </form>
  );
}

export function Banner({ line, title = "Your changes weren't saved" }: { line: string; title?: string }) {
  return (
    <div role="alert" className={styles.banner}>
      <SMIcon name="error" />
      <div className={styles.bannerText}>
        <span className={styles.bannerTitle}>{title}</span>
        <span className={styles.bannerLine}>{line}</span>
      </div>
    </div>
  );
}

export function Panel({ title, lead, banner, children }: { title: string; lead?: string; banner?: ReactNode; children: ReactNode }) {
  const id = `panel-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <section className={styles.panel} aria-labelledby={id}>
      {banner}
      <div className={styles.panelHead}>
        <h2 id={id} className={styles.h2}>
          {title}
        </h2>
        {lead ? <p className={styles.panelLead}>{lead}</p> : null}
      </div>
      {children}
    </section>
  );
}

interface FieldProps {
  label: string;
  /** Left out for a read-only field, which sends nothing. */
  name?: string;
  value: string;
  hint?: string;
  error?: string;
  type?: "text" | "email" | "tel";
  mono?: boolean;
  readOnly?: boolean;
  maxLength?: number;
}

function Hint({ hint, error }: { hint?: string; error?: string }) {
  return (
    <>
      {hint ? <span className={styles.hint}>{hint}</span> : null}
      {error ? (
        <span role="alert" className={styles.error}>
          <SMIcon name="error" size={16} />
          {error}
        </span>
      ) : null}
    </>
  );
}

export function Field({ label, name, value, hint, error, type = "text", mono, readOnly, maxLength = 200 }: FieldProps) {
  // A read-only field (the web address) sends nothing with the form.
  return (
    <label className={styles.field}>
      {label}
      <input
        type={type}
        name={readOnly ? undefined : name}
        defaultValue={value}
        readOnly={readOnly}
        maxLength={maxLength}
        aria-invalid={error ? true : undefined}
        className={`${styles.input}${mono ? ` ${styles.mono}` : ""}${error ? ` ${styles.bad}` : ""}`}
      />
      <Hint hint={hint} error={error} />
    </label>
  );
}

export function SelectField({ label, name, value, options, hint, error }: { label: string; name: string; value: string; options: readonly string[]; hint?: string; error?: string }) {
  return (
    <label className={styles.field}>
      {label}
      <span className={styles.selectWrap}>
        <select name={name} defaultValue={value} aria-invalid={error ? true : undefined} className={`${styles.input} ${styles.select}${error ? ` ${styles.bad}` : ""}`}>
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        <span className={styles.selectIcon}>
          <SMIcon name="expand_more" />
        </span>
      </span>
      <Hint hint={hint} error={error} />
    </label>
  );
}

export function AreaField({ label, name, value, error }: { label: string; name: string; value: string; error?: string }) {
  return (
    <label className={`${styles.field} ${styles.plain}`}>
      {label}
      <textarea
        name={name}
        rows={3}
        defaultValue={value}
        maxLength={2000}
        aria-invalid={error ? true : undefined}
        className={`${styles.input} ${styles.area}${error ? ` ${styles.bad}` : ""}`}
      />
      <Hint error={error} />
    </label>
  );
}

/** Fields side by side on the computer, one under the other on the phone (OS-delivery). */
export function FieldGrid({ children }: { children: ReactNode }) {
  return <div className={styles.grid}>{children}</div>;
}

/** "Shoppers can collect their order" (OS-delivery): a real checkbox, drawn as
 *  the design's check_box icon. The icon follows the box without scripts. */
export function CheckRow({ label, name, checked }: { label: string; name: string; checked: boolean }) {
  return (
    <label className={styles.check}>
      <input type="checkbox" name={name} defaultChecked={checked} className={styles.checkInput} />
      <span className={styles.checkOn}>
        <SMIcon name="check_box" fill />
      </span>
      <span className={styles.checkOff}>
        <SMIcon name="check_box_outline_blank" />
      </span>
      <span>{label}</span>
    </label>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className={styles.note}>{children}</p>;
}

/** "What shoppers see at checkout" (OS-delivery). */
export function Lines({ rows }: { rows: [string, string][] }) {
  return (
    <dl className={styles.dl}>
      {rows.map(([k, v]) => (
        <div key={k} className={styles.dlRow}>
          <dt>{k}</dt>
          <dd className={styles.dd}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
