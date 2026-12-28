"use client";
// The pieces of Settings > Store details and Delivery, copied from the
// approved designs (OS-details-full, OS-details-saved, OS-details-error,
// OS-delivery, phone and computer). A failed Save keeps what was typed and marks the field
// (OS-details-error), and a saved one shows the note (OS-details-saved).
import { useActionState, type ReactNode } from "react";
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
  children,
}: {
  action: Action;
  cancelHref: string;
  /** The note after a save, where one is drawn ("Store details saved"). */
  savedNote?: string;
  children: (state: FormState) => ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className={styles.form} noValidate>
      {children(state)}
      <div className={styles.actions}>
        <button type="submit" disabled={pending} className={`${ownerStyles.btn} ${ownerStyles.btnMain}`}>
          Save
        </button>
        <a href={cancelHref} className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`}>
          Cancel
        </a>
      </div>
      {state.ok && savedNote ? <Toast>{savedNote}</Toast> : null}
    </form>
  );
}

export function Banner({ line }: { line: string }) {
  return (
    <div role="alert" className={styles.banner}>
      <SMIcon name="error" />
      <div className={styles.bannerText}>
        <span className={styles.bannerTitle}>Your changes weren&apos;t saved</span>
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

export function CollectionRow() {
  return (
    <div className={styles.row}>
      <span className={styles.tag}>Off</span>
      <span className={styles.rowText}>Let shoppers pick up their order from you instead.</span>
      {/* Drawn as a link to OC-settings (build step 11), which isn't built yet
          and has no older page, so it shows as drawn but can't be pressed. */}
      <button type="button" aria-disabled="true" className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`}>
        Set up collection
      </button>
    </div>
  );
}
