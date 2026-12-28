"use client";
// OS-2fa-setup: scan the code (or type the key), then type the app's 6-digit
// code. A wrong code reads as OS-2fa-setup-wrong draws it; a right one turns
// two-step sign-in on and brings the backup codes (OS-2fa-codes), which live
// only in this page's memory.
import { useActionState } from "react";
import type { CodesState } from "./actions";
import { BackupCodes } from "./BackupCodes";
import { CardHead, FieldError, Steps, card, input, inputWrong, label, mono, quietBtn, solidBtn } from "./ui";
import styles from "./Security.module.css";

export function TwoStepSetup({
  qrSize,
  qrPath,
  keyText,
  action,
  cancelHref,
  doneHref,
}: {
  /** The code's width in squares, its quiet edge included. */
  qrSize: number;
  qrPath: string;
  keyText: string;
  action: (prev: CodesState, form: FormData) => Promise<CodesState>;
  cancelHref: string;
  /** Where Finish goes once the codes are saved. */
  doneHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, { codes: null, error: null });
  if (state.codes) return <BackupCodes codes={state.codes} doneHref={doneHref} />;
  const codeStyle = { ...(state.error ? inputWrong : input), fontFamily: mono, fontSize: 14 };
  return (
    <>
      <Steps at={2} />
      <section style={card}>
        <CardHead title="1. Scan this with your authenticator app" />
        <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "center" }}>
          <div
            role="img"
            aria-label="QR code to scan"
            style={{ width: 168, height: 168, flexShrink: 0, background: "#F3EEE4", border: "8px solid #F3EEE4", outline: "1px solid #DDD2BE" }}
          >
            <svg viewBox={`0 0 ${qrSize} ${qrSize}`} width="168" height="168" shapeRendering="crispEdges" aria-hidden="true" style={{ display: "block" }}>
              <path fill="#1E2A24" d={qrPath} />
            </svg>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: "1 1 220px", fontSize: 14, lineHeight: 1.5 }}>
            Can&apos;t scan it? Type this key into the app instead:
            <span style={{ fontFamily: mono, color: "#1E2A24", fontSize: 15, letterSpacing: ".08em", overflowWrap: "anywhere" }}>{keyText}</span>
          </div>
        </div>
      </section>
      <section style={card}>
        <CardHead title="2. Type the 6-digit code it shows" />
        <form action={formAction} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <label style={label}>
            Code
            <input
              type="text"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              required
              aria-invalid={state.error ? true : undefined}
              aria-describedby={state.error ? "code-error" : undefined}
              style={codeStyle}
            />
            {state.error ? <FieldError id="code-error">{state.error}</FieldError> : null}
          </label>
          <div className={styles.actions}>
            <button type="submit" style={solidBtn} disabled={pending}>
              Check code
            </button>
            <a style={quietBtn} href={cancelHref}>
              Cancel
            </a>
          </div>
        </form>
      </section>
    </>
  );
}
