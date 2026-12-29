"use client";
// The forms of a Grocery store's shopper-account pages (step 7, canvas 2):
// GR-signup with "Check your email to finish" in place, GR-signin, GR-forgot with GR-forgot-sent in place, and GR-reset.
// Words and values as drawn at 1440 and 390. Error lines are not drawn on a
// GR screen; they use the owner's approved lines and wrong-field look.
import Link from "next/link";
import type { ReactNode } from "react";
import { useServerForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import { MAX_EMAIL, MAX_NAME, MAX_PASSWORD, SIGNUP_MIN_PASSWORD } from "@/lib/shop/shopper-words";
import type { ForgotState, ResetState, SigninState, SignupState } from "@/app/[store]/account/actions";
import styles from "./Account.module.css";

type Act<S> = (prev: S, form: FormData) => Promise<S | { target: string }>;

function ErrorLine({ id, text }: { id: string; text?: string }) {
  if (!text) return null;
  return (
    <span id={id} role="alert" className={styles.err}>
      <SMIcon name="error" style={{ fontSize: 16 }} />
      {text}
    </span>
  );
}

interface FieldProps {
  id: string;
  name: string;
  label: string;
  type?: "text" | "email" | "password";
  autoComplete: string;
  max: number;
  placeholder?: string;
  error?: string;
  children?: ReactNode;
}

function Field({ id, name, label, type = "text", autoComplete, max, placeholder, error, children }: FieldProps) {
  return (
    <div className={styles.fld}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        maxLength={max}
        placeholder={placeholder}
        required
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={error ? `${styles.inp} ${styles.wrong}` : styles.inp}
      />
      {children}
      <ErrorLine id={`${id}-error`} text={error} />
    </div>
  );
}

function Arrow() {
  return <SMIcon name="arrow_forward" style={{ fontSize: 16 }} />;
}

/** GR-signup (its heading and form), then "Check your email to finish" in
 *  place, for a new and an existing email alike (approved 29 Dec, in the
 *  style of GR-forgot-sent; the email never goes in the address bar). */
export function SignupScreen({ action, storeName, signinHref, termsHref, privacyHref }: { action: Act<SignupState>; storeName: string; signinHref: string; termsHref: string; privacyHref: string }) {
  const { state, pending, formProps } = useServerForm(action, { errors: {} });
  if (state.sentTo) {
    return (
      <section className={styles.split}>
        <div>
          <span className={styles.kick}>Your account</span>
          <h1 className={styles.disp}>Check your email to finish</h1>
          <p className={styles.intro} role="status">
            We&apos;ve sent a link to {state.sentTo}. Open it to finish setting up your account.
          </p>
        </div>
        <div className={styles.form}>
          <Link href={signinHref} prefetch={false} className={styles.textLink}>
            Back to sign in
          </Link>
        </div>
      </section>
    );
  }
  const e = state.errors;
  return (
    <section className={`${styles.split} ${styles.splitWide}`}>
      <div>
        <span className={styles.kick}>Your account</span>
        <h1 className={`${styles.disp} ${styles.disp40}`}>Create an account</h1>
        <p className={styles.intro}>Check out faster, follow your orders and keep your delivery addresses. Your account here is for {storeName} only.</p>
      </div>
    <form {...formProps} className={styles.form} noValidate>
      <div className={styles.tabs}>
        <Link href={signinHref} prefetch={false} className={styles.tab}>
          Sign in
        </Link>
        <span aria-current="page" className={styles.tabOn}>
          Create account
        </span>
      </div>
      <ErrorLine id="signup-form-error" text={e.form} />
      <div className={styles.row2}>
        <Field id="signup-first" name="firstName" label="First name" autoComplete="given-name" max={MAX_NAME} placeholder="Thandi" error={e.firstName} />
        <Field id="signup-last" name="lastName" label="Last name" autoComplete="family-name" max={MAX_NAME} placeholder="Mokoena" error={e.lastName} />
      </div>
      <Field id="signup-email" name="email" label="Email" type="email" autoComplete="email" max={MAX_EMAIL} error={e.email} />
      <Field id="signup-password" name="password" label="Password" type="password" autoComplete="new-password" max={MAX_PASSWORD} error={e.password}>
        <span className={styles.hint}>At least {SIGNUP_MIN_PASSWORD} characters. A short sentence works well.</span>
      </Field>
      <label className={styles.check}>
        <input type="checkbox" name="news" className={styles.box} />
        <span>Send me news and offers from {storeName}. You can stop these any time.</span>
      </label>
      <p className={styles.small}>
        By creating an account you agree to this store’s{" "}
        <a href={termsHref} className={styles.inline}>
          terms
        </a>{" "}
        and{" "}
        <a href={privacyHref} className={styles.inline}>
          privacy notice
        </a>
        .
      </p>
      <button type="submit" className={`${styles.b} ${styles.solid} ${styles.lg}`} disabled={pending}>
        Create account
        <Arrow />
      </button>
    </form>
    </section>
  );
}

/** GR-signin's form. */
export function SigninForm({ action, next, signupHref, forgotHref }: { action: Act<SigninState>; next: string | null; signupHref: string; forgotHref: string }) {
  const { state, pending, formProps } = useServerForm(action, { errors: {} });
  const e = state.errors;
  return (
    <form {...formProps} className={styles.form} noValidate>
      <div className={styles.tabs}>
        <span aria-current="page" className={`${styles.tabOn} ${styles.tabPad}`}>
          Sign in
        </span>
        <Link href={signupHref} prefetch={false} className={`${styles.tab} ${styles.tabPad}`}>
          Create account
        </Link>
      </div>
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <ErrorLine id="signin-form-error" text={e.form} />
      <Field id="signin-email" name="email" label="Email" type="email" autoComplete="email" max={MAX_EMAIL} placeholder="you@email.com" error={e.email} />
      <Field id="signin-password" name="password" label="Password" type="password" autoComplete="current-password" max={MAX_PASSWORD} placeholder="Your password" error={e.password} />
      <Link href={forgotHref} prefetch={false} className={styles.textLink}>
        Forgot your password?
      </Link>
      <button type="submit" className={`${styles.b} ${styles.solid} ${styles.lg}`} disabled={pending}>
        Sign in
        <Arrow />
      </button>
      <p className={styles.muted13}>
        New here?{" "}
        <Link href={signupHref} prefetch={false} className={styles.inline}>
          Create an account
        </Link>
      </p>
    </form>
  );
}

/** GR-forgot, then GR-forgot-sent on the same page (the email never goes in the address bar). */
export function ForgotForm({ action, signinHref }: { action: (prev: ForgotState, form: FormData) => Promise<ForgotState>; signinHref: string }) {
  const { state, pending, formProps } = useServerForm(action, { sentTo: null, error: null });
  return (
    <section className={styles.split}>
      <div>
        <span className={styles.kick}>Your account</span>
        <h1 className={styles.disp}>{state.sentTo ? "Check your email" : "Forgot your password"}</h1>
        <p className={styles.intro} role={state.sentTo ? "status" : undefined}>
          {state.sentTo
            ? `If there's an account for ${state.sentTo}, a link to set a new password is on its way. It works for 30 minutes and only once.`
            : "Type the email you signed up with. We'll send a link to set a new password."}
        </p>
      </div>
      {state.sentTo ? (
        <form {...formProps} className={styles.form}>
          <div className={styles.note}>
            <SMIcon name="mark_email_read" style={{ fontSize: 24 }} />
            <p>Can&apos;t see it? Look in spam, or wait a minute and send it again. For your safety we don&apos;t say whether an email has an account.</p>
          </div>
          <input type="hidden" name="email" value={state.sentTo} />
          <button type="submit" className={`${styles.b} ${styles.out} ${styles.lg}`} disabled={pending}>
            Send it again
          </button>
          <Link href={signinHref} prefetch={false} className={styles.textLink}>
            Back to sign in
          </Link>
        </form>
      ) : (
        <form {...formProps} className={styles.form} noValidate>
          <Field id="forgot-email" name="email" label="Email" type="email" autoComplete="email" max={MAX_EMAIL} placeholder="you@email.com" error={state.error ?? undefined} />
          <button type="submit" className={`${styles.b} ${styles.solid} ${styles.lg}`} disabled={pending}>
            Send reset link
            <Arrow />
          </button>
          <Link href={signinHref} prefetch={false} className={styles.textLink}>
            Back to sign in
          </Link>
        </form>
      )}
    </section>
  );
}

/** GR-reset's form: the new password twice. */
export function ResetForm({ action, token }: { action: Act<ResetState>; token: string }) {
  const { state, pending, formProps } = useServerForm(action, { errors: {} });
  return (
    <form {...formProps} className={styles.form} noValidate>
      <input type="hidden" name="token" value={token} />
      <Field id="reset-next" name="next" label="New password" type="password" autoComplete="new-password" max={MAX_PASSWORD} error={state.errors.next} />
      <Field id="reset-again" name="again" label="Type it again" type="password" autoComplete="new-password" max={MAX_PASSWORD} error={state.errors.again} />
      <button type="submit" className={`${styles.b} ${styles.solid} ${styles.lg}`} disabled={pending}>
        Save new password
        <Arrow />
      </button>
    </form>
  );
}
