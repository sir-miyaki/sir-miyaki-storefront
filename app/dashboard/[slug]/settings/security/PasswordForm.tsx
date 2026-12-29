"use client";
// The Change password form in its dialog (OS-security-pw, OS-security-pwwrong
// and the approved error lines of 28 Dec 2026). The server action checks the
// current password, saves the new one and signs out every other device.
import { useServerForm } from "@/components/platform/serverForm";
import type { PasswordState } from "./actions";
import type { PasswordField } from "@/lib/dashboard/security-text";
import { FieldError, hint, input, inputWrong, label, quietBtn, solidBtn } from "./ui";
import styles from "./Security.module.css";

const FIELDS: { name: PasswordField; text: string; auto: string; hint?: string }[] = [
  { name: "current", text: "Current password", auto: "current-password" },
  { name: "next", text: "New password", auto: "new-password", hint: "At least 12 characters." },
  { name: "again", text: "New password again", auto: "new-password" },
];

export function PasswordForm({ action, cancelHref }: { action: (prev: PasswordState, form: FormData) => Promise<PasswordState>; cancelHref: string }) {
  const { state, pending, formProps } = useServerForm(action, { errors: {} });
  return (
    <form {...formProps} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {FIELDS.map((f) => {
        const error = state.errors[f.name];
        const id = `pw-${f.name}-error`;
        return (
          <label key={f.name} style={label}>
            {f.text}
            <input
              type="password"
              name={f.name}
              autoComplete={f.auto}
              maxLength={128}
              required
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? id : undefined}
              style={error ? inputWrong : input}
            />
            {error ? <FieldError id={id}>{error}</FieldError> : f.hint ? <span style={hint}>{f.hint}</span> : null}
          </label>
        );
      })}
      <p style={{ margin: 0, fontSize: 14 }}>You stay signed in here. Other devices are signed out.</p>
      <div className={styles.actions}>
        <button type="submit" style={solidBtn} disabled={pending}>
          Save new password
        </button>
        <a style={quietBtn} href={cancelHref}>
          Cancel
        </a>
      </div>
    </form>
  );
}
