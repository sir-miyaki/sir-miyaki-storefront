// GR-contact's form: name, email and message, posted to a server action that
// checks everything again. GR-contact draws no sent state, so a plain line
// stands in (listed as undrawn).
"use client";

import { useActionState } from "react";
import { HELP_LIMITS, HELP_WORDS as W } from "@/lib/shop/store-help-words";
import type { HelpFormState } from "@/lib/shop/help-form-state";
import styles from "./Help.module.css";

export function ContactForm({ action }: { action: (prev: HelpFormState, form: FormData) => Promise<HelpFormState> }) {
  const [state, submit, pending] = useActionState(action, { errors: {} });
  if (state.sent) {
    return (
      <div className={styles.form}>
        <p role="status" className={styles.body15}>
          {W.contactSent}
        </p>
      </div>
    );
  }
  const e = state.errors;
  return (
    <form action={submit} className={styles.form} noValidate>
      <label className={styles.fld}>
        <span className={styles.k10}>{W.contactName}</span>
        <input className={styles.inp} name="name" placeholder={W.contactNamePh} autoComplete="name" maxLength={HELP_LIMITS.name} required aria-invalid={e.name ? true : undefined} />
        {e.name ? <p className={styles.err}>{e.name}</p> : null}
      </label>
      <label className={styles.fld}>
        <span className={styles.k10}>{W.contactEmail}</span>
        <input className={styles.inp} type="email" name="email" placeholder={W.contactEmailPh} autoComplete="email" maxLength={HELP_LIMITS.email} required aria-invalid={e.email ? true : undefined} />
        {e.email ? <p className={styles.err}>{e.email}</p> : null}
      </label>
      <label className={styles.fld} style={{ flex: "none" }}>
        <span className={styles.k10}>{W.contactMessage}</span>
        <textarea className={styles.area} name="message" placeholder={W.contactMessagePh} maxLength={HELP_LIMITS.message} required aria-invalid={e.message ? true : undefined} />
        {e.message ? <p className={styles.err}>{e.message}</p> : null}
      </label>
      <input type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1 }} />
      {e.form ? <p role="alert" className={styles.err}>{e.form}</p> : null}
      <button type="submit" className={`${styles.b} ${styles.solid} ${styles.lg}`} disabled={pending}>
        {W.contactSend}
      </button>
    </form>
  );
}
