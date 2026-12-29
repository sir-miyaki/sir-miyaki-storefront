"use client";
// KW-forgot and KW-forgot-sent (phone and computer): the email form, and
// after "Send reset link" the same answer for every address. The address
// stays in this page only, never in the address bar.
import { useServerForm } from "@/components/platform/serverForm";
import type { ForgotState } from "@/app/signin/forgot/actions";
import { SMIcon } from "@/components/ui/SMIcon";
import { ALERT, WRONG_EDGE, MAX_EMAIL } from "./errors";
import styles from "./auth.module.css";

type Action = (prev: ForgotState, form: FormData) => Promise<ForgotState>;

export function ForgotForm({ action, signinHref }: { action: Action; signinHref: string }) {
  const { state, pending, formProps } = useServerForm(action, { sentTo: null, error: null });
  if (state.sentTo) {
    return (
      <section className={styles.step} aria-labelledby="forgot-title">
        <div>
          <span className={styles.stepKicker}>Kgosi</span>
          <h1 id="forgot-title" className={styles.stepTitle}>
            Check your email
          </h1>
          <p className={styles.stepLine} role="status">
            If there&apos;s an account for {state.sentTo}, a link to set a new password is on its way. It works for 30 minutes and only once.
          </p>
        </div>
        <form {...formProps} className={styles.form}>
          <div className={styles.note}>
            <SMIcon name="mark_email_read" style={{ fontSize: 24 }} />
            <p>Can&apos;t see it? Look in spam, or wait a minute and send it again. For your safety we don&apos;t say whether an email has an account.</p>
          </div>
          <input type="hidden" name="email" value={state.sentTo} />
          <button type="submit" className={styles.outline} disabled={pending}>
            Send it again
          </button>
          <a href={signinHref} className={styles.textLink}>
            Back to sign in
          </a>
        </form>
      </section>
    );
  }
  return (
    <section className={styles.step} aria-labelledby="forgot-title">
      <div>
        <span className={styles.stepKicker}>Kgosi</span>
        <h1 id="forgot-title" className={styles.stepTitle}>
          Forgot your password
        </h1>
        <p className={styles.stepLine}>Type the email you signed up with. We&apos;ll send a link to set a new password.</p>
      </div>
      <form {...formProps} className={styles.form} noValidate>
        <div className={styles.field}>
          <label htmlFor="forgot-email" className={styles.label}>
            Email
          </label>
          <input
            id="forgot-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={MAX_EMAIL}
            placeholder="you@email.com"
            required
            aria-invalid={state.error ? true : undefined}
            aria-describedby={state.error ? "forgot-error" : undefined}
            className={styles.input}
            style={state.error ? WRONG_EDGE : undefined}
          />
          {state.error ? (
            <span id="forgot-error" role="alert" className={styles.fieldError} style={{ color: ALERT }}>
              <SMIcon name="error" style={{ fontSize: 16 }} />
              {state.error}
            </span>
          ) : null}
        </div>
        <button type="submit" className={styles.submit} disabled={pending}>
          Send reset link
          <SMIcon name="arrow_forward" style={{ fontSize: 16 }} />
        </button>
        <a href={signinHref} className={styles.textLink}>
          Back to sign in
        </a>
      </form>
    </section>
  );
}

export default ForgotForm;
