"use client";
// KW-reset (phone and computer): the new password twice. Errors use the
// approved Settings, Security lines ("Use at least 12 characters.",
// "These don’t match. Type the new password again.").
import { useServerForm } from "@/components/platform/serverForm";
import type { ResetState } from "@/app/signin/reset/actions";
import { SMIcon } from "@/components/ui/SMIcon";
import { ALERT, WRONG_EDGE, MAX_PASSWORD } from "./errors";
import styles from "./auth.module.css";

type Action = (prev: ResetState, form: FormData) => Promise<ResetState | { target: string }>;

const FIELDS = [
  { name: "next", text: "New password" },
  { name: "again", text: "Type it again" },
] as const;

export function ResetForm({ action, token }: { action: Action; token: string }) {
  const { state, pending, formProps } = useServerForm(action, { errors: {} });
  return (
    <form {...formProps} className={styles.form} noValidate>
      <input type="hidden" name="token" value={token} />
      {FIELDS.map((f) => {
        const error = state.errors[f.name];
        const id = `reset-${f.name}`;
        return (
          <div key={f.name} className={styles.field}>
            <label htmlFor={id} className={styles.label}>
              {f.text}
            </label>
            <input
              id={id}
              name={f.name}
              type="password"
              autoComplete="new-password"
              maxLength={MAX_PASSWORD}
              required
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              className={styles.input}
              style={error ? WRONG_EDGE : undefined}
            />
            {error ? (
              <span id={`${id}-error`} role="alert" className={styles.fieldError} style={{ color: ALERT }}>
                <SMIcon name="error" style={{ fontSize: 16 }} />
                {error}
              </span>
            ) : null}
          </div>
        );
      })}
      <button type="submit" className={styles.submit} disabled={pending}>
        Save new password
        <SMIcon name="arrow_forward" style={{ fontSize: 16 }} />
      </button>
    </form>
  );
}

export default ResetForm;
