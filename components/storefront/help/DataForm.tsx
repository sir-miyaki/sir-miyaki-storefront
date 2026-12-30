// GR-data's form: the email, the four choices (radio buttons drawn as chips,
// the first picked) and the optional note. It posts to a server action that
// checks everything again; on success the action opens GR-data-sent.
"use client";

import { useActionState } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import { HELP_LIMITS, HELP_WORDS as W, POPIA_KINDS, COOKIE_SETTINGS_LINK } from "@/lib/shop/store-help-words";
import type { HelpFormState } from "@/lib/shop/help-form-state";
import styles from "./Help.module.css";

export function DataForm({ action }: { action: (prev: HelpFormState, form: FormData) => Promise<HelpFormState> }) {
  const [state, submit, pending] = useActionState(action, { errors: {} });
  const e = state.errors;
  return (
    <form action={submit} className={styles.dataCol} noValidate>
      <label className={styles.fld}>
        <span className={styles.k10}>{W.dataEmail}</span>
        <input className={styles.inp} type="email" name="email" placeholder={W.dataEmailPh} autoComplete="email" maxLength={HELP_LIMITS.email} required aria-invalid={e.email ? true : undefined} aria-describedby={e.email ? "data-email-err" : undefined} />
        {e.email ? <p id="data-email-err" className={styles.err}>{e.email}</p> : null}
      </label>
      <fieldset className={styles.ask}>
        <legend className={styles.k10}>{W.dataWhat}</legend>
        <div className={styles.chips}>
          {POPIA_KINDS.map((k, i) => (
            <label key={k.value} className={styles.chip}>
              <input type="radio" name="kind" value={k.value} defaultChecked={i === 0} />
              {k.label}
            </label>
          ))}
        </div>
        {e.kind ? <p className={styles.err}>{e.kind}</p> : null}
      </fieldset>
      <label className={styles.fld} style={{ flex: "none" }}>
        <span className={styles.k10}>{W.dataNote}</span>
        <textarea className={styles.areaNote} name="note" placeholder={W.dataNotePh} maxLength={HELP_LIMITS.note} aria-invalid={e.note ? true : undefined} />
        {e.note ? <p className={styles.err}>{e.note}</p> : null}
      </label>
      {/* A field people never see: a script that fills it is dropped. */}
      <input type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1 }} />
      <p className={styles.check}>{W.dataCheck}</p>
      {e.form ? <p role="alert" className={styles.err}>{e.form}</p> : null}
      <button type="submit" className={`${styles.b} ${styles.solid} ${styles.lg}`} disabled={pending}>
        {W.dataSend}
        <SMIcon name="arrow_forward" size={16} />
      </button>
      <div className={styles.links}>
        <a href={COOKIE_SETTINGS_LINK} className={styles.textLink}>
          {W.cookieSettings}
        </a>
      </div>
    </form>
  );
}
