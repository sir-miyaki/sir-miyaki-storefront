"use client";

// The sign-in step that asks for the code (KW-2fa): the 6-digit code from the
// authenticator app, or one of the backup codes (8 digits), which the same
// field takes. Posts to Better Auth's two-factor plugin, which signs in only
// with a right code, allows five tries per sign-in and then asks for the
// password again.
import { useEffect, useState, type FormEvent } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import { WRONG_CODE, cleanCode } from "@/lib/dashboard/security-text";
import { ERRORS } from "./errors";
import { goTo } from "./navigate";
import styles from "./auth.module.css";

export const VERIFY_TOTP_URL = "/api/kauth/two-factor/verify-totp";
export const VERIFY_BACKUP_URL = "/api/kauth/two-factor/verify-backup-code";

export function TwoStepForm({ next, signinHref }: { next: string; signinHref: string }) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setReady(true), []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const code = cleanCode(new FormData(event.currentTarget).get("code"));
    const url = /^\d{6}$/.test(code) ? VERIFY_TOTP_URL : /^\d{8}$/.test(code) ? VERIFY_BACKUP_URL : null;
    if (!url) {
      setError(WRONG_CODE);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (res.ok) {
        goTo(next);
        return;
      }
      const why = await errorCode(res);
      if (res.status === 429 || why === "ACCOUNT_TEMPORARILY_LOCKED") setError(ERRORS.tooManyTries);
      else if (why === "INVALID_TWO_FACTOR_COOKIE" || why === "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE") {
        // Ten minutes passed, or too many wrong codes: start again.
        goTo(signinHref);
        return;
      } else setError(WRONG_CODE);
    } catch {
      setError(ERRORS.offline);
    }
    setBusy(false);
  }

  return (
    <form className={styles.form} method="post" onSubmit={onSubmit} noValidate aria-describedby={error ? "twostep-error" : undefined}>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>Open your authenticator app and type the 6-digit code for Kgosi.</p>
      {error ? (
        <p id="twostep-error" className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.field}>
        <label htmlFor="twostep-code" className={styles.label}>
          Code
        </label>
        <input
          id="twostep-code"
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={11}
          required
          className={styles.input}
        />
      </div>
      <button type="submit" className={styles.submit} disabled={!ready || busy}>
        Sign in
        <SMIcon name="arrow_forward" style={{ fontSize: 16 }} />
      </button>
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
        {/* The one Code field takes a backup code too (8 digits), so this
            link only puts the cursor in it. */}
        <a
          href="#twostep-code"
          onClick={(event) => {
            event.preventDefault();
            document.getElementById("twostep-code")?.focus();
          }}
          style={{ fontSize: 13, textDecoration: "underline", textUnderlineOffset: 3, color: "var(--fg-heading)" }}>
          Use a backup code instead
        </a>
        <a href={signinHref} style={{ fontSize: 13, textDecoration: "underline", textUnderlineOffset: 3, color: "var(--fg-heading)" }}>
          Back to sign in
        </a>
      </div>
    </form>
  );
}

async function errorCode(res: Response): Promise<string> {
  try {
    const body: unknown = await res.json();
    return body && typeof body === "object" && "code" in body && typeof body.code === "string" ? body.code : "";
  } catch {
    return "";
  }
}

export default TwoStepForm;
