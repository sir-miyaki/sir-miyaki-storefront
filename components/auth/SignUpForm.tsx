"use client";

// Kgosi sign-up form. Posts to Better Auth (/api/kauth/sign-up/email), which
// signs the new owner in, then goes to `next` (made safe by the server page).
import { useEffect, useState, type FormEvent } from "react";
import {
  ERRORS,
  MAX_EMAIL,
  MAX_NAME,
  MAX_PASSWORD,
  MIN_PASSWORD,
  friendlyError,
  looksLikeEmail,
} from "./errors";
import { goTo } from "./navigate";
import styles from "./auth.module.css";

export const SIGN_UP_URL = "/api/kauth/sign-up/email";
export const PASSWORD_RULE = `At least ${MIN_PASSWORD} characters. A short sentence works well.`;

export function SignUpForm({ next, signinHref }: { next: string; signinHref: string }) {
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
    const name = String(data.get("name") ?? "").trim();
    const email = String(data.get("email") ?? "").trim().toLowerCase();
    const password = String(data.get("password") ?? "");
    if (name.length < 1 || name.length > MAX_NAME) return setError(ERRORS.name);
    if (!looksLikeEmail(email)) return setError(ERRORS.badEmail);
    if (password.length < MIN_PASSWORD) return setError(ERRORS.shortPassword);
    if (password.length > MAX_PASSWORD) return setError(ERRORS.longPassword);

    setBusy(true);
    setError(null);
    try {
      const res = await fetch(SIGN_UP_URL, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      if (res.ok) {
        goTo(next);
        return;
      }
      setError(await friendlyError(res, "signup"));
    } catch {
      setError(ERRORS.offline);
    }
    setBusy(false);
  }

  return (
    <form className={styles.form} method="post" onSubmit={onSubmit} noValidate aria-describedby={error ? "signup-error" : undefined}>
      {error ? (
        <p id="signup-error" className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.field}>
        <label htmlFor="signup-name" className={styles.label}>
          Your name
        </label>
        <input
          id="signup-name"
          name="name"
          type="text"
          autoComplete="name"
          maxLength={MAX_NAME}
          required
          className={styles.input}
        />
      </div>
      <div className={styles.field}>
        <label htmlFor="signup-email" className={styles.label}>
          Email
        </label>
        <input
          id="signup-email"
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
        <label htmlFor="signup-password" className={styles.label}>
          Password
        </label>
        <input
          id="signup-password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          maxLength={MAX_PASSWORD}
          aria-describedby="signup-password-rule"
          required
          className={styles.input}
        />
        <p id="signup-password-rule" className={styles.hint}>
          {PASSWORD_RULE}
        </p>
      </div>
      <button type="submit" className={styles.submit} disabled={!ready || busy}>
        {busy ? "Creating your account..." : "Create account"}
      </button>
      <p className={styles.switchLine}>
        Already have an account? <a href={signinHref}>Sign in</a>
      </p>
    </form>
  );
}

export default SignUpForm;
