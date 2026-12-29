"use client";
// OS-2fa-password: turning two-step sign-in on asks for the password first,
// so someone using a stolen session can't lock the owner out.
import { useServerForm } from "@/components/platform/serverForm";
import type { PasswordStepState } from "./actions";
import { CardHead, FieldError, card, input, inputWrong, label, quietBtn, solidBtn } from "./ui";
import styles from "./Security.module.css";

export function TwoStepPassword({ action, cancelHref }: { action: (prev: PasswordStepState, form: FormData) => Promise<PasswordStepState>; cancelHref: string }) {
  const { state, pending, formProps } = useServerForm(action, { error: null });
  return (
    <section style={card}>
      <CardHead title="First, type your password">So nobody else who opens your store on this device can turn on two-step sign-in and lock you out.</CardHead>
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
            aria-describedby={state.error ? "on-error" : undefined}
            style={state.error ? inputWrong : input}
          />
          {state.error ? <FieldError id="on-error">{state.error}</FieldError> : null}
        </label>
        <div className={styles.actions}>
          <button type="submit" style={solidBtn} disabled={pending}>
            Continue
          </button>
          <a style={quietBtn} href={cancelHref}>
            Cancel
          </a>
        </div>
      </form>
    </section>
  );
}
