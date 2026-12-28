"use client";

// The sign-in step that asks for the code: the 6-digit code from the
// authenticator app (KW-2fa), or one of the backup codes (KW-2fa-backup,
// where "Use a backup code instead" goes). A wrong code reads as
// KW-2fa-wrong draws it, under the field, and a wrong backup code as
// KW-2fa-backup-wrong draws it. Posts to Better Auth's two-factor
// plugin, which signs in only with a right code, allows five tries per
// sign-in and then asks for the password again.
import { useEffect, useState, type FormEvent } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import { WRONG_BACKUP_CODE, WRONG_CODE, cleanCode } from "@/lib/dashboard/security-text";
import { ERRORS } from "./errors";
import { goTo } from "./navigate";
import styles from "./auth.module.css";

/** KW-2fa-wrong's red, for the field's edge and the line under it. */
const ALERT = "#8C2F23";

export const VERIFY_TOTP_URL = "/api/kauth/two-factor/verify-totp";
export const VERIFY_BACKUP_URL = "/api/kauth/two-factor/verify-backup-code";

export function TwoStepForm({ next, signinHref, backup, otherHref }: { next: string; signinHref: string; backup: boolean; otherHref: string }) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setReady(true), []);

  const wrong = backup ? WRONG_BACKUP_CODE : WRONG_CODE;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const code = cleanCode(new FormData(event.currentTarget).get("code"));
    // A backup code is 8 letters and digits ("7KQ2-M4PX", lib/kgosi-auth.ts).
    const url = backup ? (/^[A-Z0-9]{8}$/.test(code) ? VERIFY_BACKUP_URL : null) : /^\d{6}$/.test(code) ? VERIFY_TOTP_URL : null;
    if (!url) {
      setError(wrong);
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
      } else setError(wrong);
    } catch {
      setError(ERRORS.offline);
    }
    setBusy(false);
  }

  const linkStyle = { fontSize: 13, textDecoration: "underline", textUnderlineOffset: 3, color: "var(--fg-heading)" } as const;
  return (
    <form className={styles.form} method="post" onSubmit={onSubmit} noValidate>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>
        {backup
          ? "Type one of the backup codes you saved when you turned on two-step sign-in. Each code works once."
          : "Open your authenticator app and type the 6-digit code for Kgosi."}
      </p>
      <div className={styles.field}>
        <label htmlFor="twostep-code" className={styles.label}>
          {backup ? "Backup code" : "Code"}
        </label>
        <input
          id="twostep-code"
          name="code"
          type="text"
          inputMode={backup ? "text" : "numeric"}
          autoComplete="one-time-code"
          autoCapitalize={backup ? "characters" : undefined}
          maxLength={11}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "twostep-error" : undefined}
          className={styles.input}
          style={error ? { borderColor: ALERT, borderWidth: 2 } : undefined}
        />
      </div>
      {error ? (
        <span id="twostep-error" role="alert" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 500, color: ALERT }}>
          <SMIcon name="error" style={{ fontSize: 16 }} />
          {error}
        </span>
      ) : null}
      <button type="submit" className={styles.submit} disabled={!ready || busy}>
        Sign in
        <SMIcon name="arrow_forward" style={{ fontSize: 16 }} />
      </button>
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
        <a href={otherHref} style={linkStyle}>
          {backup ? "Use your authenticator app instead" : "Use a backup code instead"}
        </a>
        <a href={signinHref} style={linkStyle}>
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
