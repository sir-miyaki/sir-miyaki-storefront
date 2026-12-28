"use client";
// OS-2fa-setup: scan the code (or type the key), then type the app's 6-digit
// code. A right code turns two-step sign-in on and brings the backup codes
// (OS-2fa-backup), which live only in this page's memory.
import { useActionState } from "react";
import type { CodesState } from "./actions";
import { BackupCodes } from "./BackupCodes";
import { CardHead, FieldError, card, hint, input, inputWrong, label, mono, quietBtn, solidBtn } from "./ui";
import styles from "./Security.module.css";

export function TwoStepSetup({
  qrSize,
  qrPath,
  keyText,
  action,
  doneHref,
}: {
  /** The code's width in squares, its quiet edge included. */
  qrSize: number;
  qrPath: string;
  keyText: string;
  action: (prev: CodesState, form: FormData) => Promise<CodesState>;
  doneHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, { codes: null, error: null });
  if (state.codes) return <BackupCodes codes={state.codes} doneHref={doneHref} justTurnedOn />;
  const codeStyle = { ...(state.error ? inputWrong : input), fontFamily: mono, fontSize: 14 };
  return (
    <section style={card}>
      <CardHead title="Turn on two-step sign-in">You need an authenticator app on your phone, such as Google Authenticator or Microsoft Authenticator.</CardHead>
      <ol style={{ margin: 0, paddingLeft: 20, fontSize: 14, lineHeight: 1.8 }}>
        <li>Open your authenticator app and add a new account.</li>
        <li>Scan this code, or type the key under it.</li>
        <li>Type the 6-digit code the app shows.</li>
      </ol>
      <div role="img" aria-label="QR code to scan with your authenticator app" style={{ width: 168, height: 168, background: "#FFFFFF", border: "12px solid #FFFFFF", outline: "1px solid #DDD2BE" }}>
        <svg viewBox={`0 0 ${qrSize} ${qrSize}`} width="168" height="168" shapeRendering="crispEdges" aria-hidden="true" style={{ display: "block" }}>
          <path fill="#1E2A24" d={qrPath} />
        </svg>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 500, color: "#1E2A24" }}>
        Key, if you can’t scan
        <code
          style={{
            display: "flex",
            alignItems: "center",
            minHeight: 44,
            padding: "0 12px",
            background: "#ECE5D8",
            border: "1px solid #DDD2BE",
            borderRadius: 2,
            font: `14px ${mono}`,
            overflowWrap: "anywhere",
          }}
        >
          {keyText}
        </code>
      </div>
      <form action={formAction} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <label style={label}>
          6-digit code
          <input
            type="text"
            name="code"
            placeholder="123 456"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            required
            aria-invalid={state.error ? true : undefined}
            aria-describedby={state.error ? "code-error" : undefined}
            style={codeStyle}
          />
          {state.error ? <FieldError id="code-error">{state.error}</FieldError> : <span style={hint}>The code changes every 30 seconds.</span>}
        </label>
        <div className={styles.actions}>
          <button type="submit" style={solidBtn} disabled={pending}>
            Turn on
          </button>
          <a style={quietBtn} href={doneHref}>
            Cancel
          </a>
        </div>
      </form>
    </section>
  );
}
