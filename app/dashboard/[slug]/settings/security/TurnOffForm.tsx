"use client";
// OS-2fa-off: turning two-step sign-in off needs the password.
import { useServerForm } from "@/components/platform/serverForm";
import type { TurnOffState } from "./actions";
import { CardHead, FieldError, card, input, inputWrong, label, quietBtn, redBtn } from "./ui";
import styles from "./Security.module.css";

export function TurnOffForm({ action, keepHref }: { action: (prev: TurnOffState, form: FormData) => Promise<TurnOffState>; keepHref: string }) {
  const { state, pending, formProps } = useServerForm(action, { error: null });
  return (
    <section style={card}>
      <CardHead title="Turn off two-step sign-in?">Type your password to confirm it’s you.</CardHead>
      <ul style={{ margin: 0, paddingLeft: 20, fontSize: 14, lineHeight: 1.8 }}>
        <li>Signing in will need only your password again.</li>
        <li>Your backup codes stop working.</li>
      </ul>
      <form {...formProps} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <label style={label}>
          Your password
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            maxLength={128}
            required
            aria-invalid={state.error ? true : undefined}
            aria-describedby={state.error ? "off-error" : undefined}
            style={state.error ? inputWrong : input}
          />
          {state.error ? <FieldError id="off-error">{state.error}</FieldError> : null}
        </label>
        <div className={styles.actions}>
          <button type="submit" style={redBtn} disabled={pending}>
            Turn off
          </button>
          <a style={quietBtn} href={keepHref}>
            Keep it on
          </a>
        </div>
      </form>
    </section>
  );
}
