"use client";

// Kgosi sign-in form. Posts to Better Auth (/api/kauth/sign-in/email) and, on
// success, goes to `next`, which the server page already made safe.
import { useEffect, useState, type FormEvent } from "react";
import { ERRORS, MAX_EMAIL, MAX_PASSWORD, friendlyError, looksLikeEmail } from "./errors";
import { goTo } from "./navigate";
import styles from "./auth.module.css";

/** KW-forgot. */
export const FORGOT_HREF = "/signin/forgot";
export const SIGN_IN_URL = "/api/kauth/sign-in/email";

export function SignInForm({ next, signupHref }: { next: string; signupHref: string }) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The button stays off until this script runs, so a password is never sent
  // as a plain form post.
  useEffect(() => setReady(true), []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim().toLowerCase();
    const password = String(data.get("password") ?? "");
    if (!looksLikeEmail(email) || password.length === 0 || password.length > MAX_PASSWORD) {
      setError(ERRORS.wrongDetails);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(SIGN_IN_URL, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (res.ok) {
        // Two-step sign-in is on: nobody is signed in until the code (KW-2fa).
        goTo((await needsCode(res)) ? twoStepHref(next) : next);
        return;
      }
      setError(await friendlyError(res, "signin"));
    } catch {
      setError(ERRORS.offline);
    }
    setBusy(false);
  }

  return (
    <form className={styles.form} method="post" onSubmit={onSubmit} noValidate aria-describedby={error ? "signin-error" : undefined}>
      {error ? (
        <p id="signin-error" className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.field}>
        <label htmlFor="signin-email" className={styles.label}>
          Email
        </label>
        <input
          id="signin-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={MAX_EMAIL}
          required
          className={styles.input}
        />
      </div>
      <div className={styles.field}>
        <label htmlFor="signin-password" className={styles.label}>
          Password
        </label>
        <input
          id="signin-password"
          name="password"
          type="password"
          autoComplete="current-password"
          maxLength={MAX_PASSWORD}
          required
          className={styles.input}
        />
      </div>
      {/* KW-signin: the link sits under the password, above the button. */}
      <a href={FORGOT_HREF} className={styles.textLink}>
        Forgot your password?
      </a>
      <button type="submit" className={styles.submit} disabled={!ready || busy}>
        {busy ? "Signing in..." : "Sign in"}
      </button>
      <p className={styles.switchLine}>
        No account yet? <a href={signupHref}>Create an account</a>
      </p>
    </form>
  );
}

/** The code step, keeping where the person was going. */
export function twoStepHref(next: string): string {
  return `/signin/two-step?next=${encodeURIComponent(next)}`;
}

async function needsCode(res: Response): Promise<boolean> {
  try {
    const body: unknown = await res.json();
    return !!body && typeof body === "object" && "twoFactorRedirect" in body && body.twoFactorRedirect === true;
  } catch {
    return false;
  }
}

export default SignInForm;
