"use client";
// "Your PayFast details" (FC-form), with FC-checking while PayFast checks the
// details and FC-error-pass (and the approved error lines) when it doesn't
// accept them. The passphrase is never sent back to the browser: after a
// failed check its box is empty again.
import { useServerForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import { Panel, ownerStyles } from "@/components/owner/OwnerPage";
import type { PayfastFormState } from "@/lib/dashboard/payments-form";
import { payfastProblemText } from "@/lib/dashboard/payfast-words";
import styles from "./Payments.module.css";

type FieldName = "merchantId" | "merchantKey" | "passphrase";

export function PayfastForm({
  action,
  cancelHref,
  merchantId,
  merchantKey,
}: {
  action: (prev: PayfastFormState, form: FormData) => Promise<PayfastFormState>;
  cancelHref: string;
  merchantId: string;
  merchantKey: string;
}) {
  const { state, pending, formProps } = useServerForm(action, { merchantId, merchantKey });
  // While a new check runs (FC-checking), the last error is gone.
  const problem = !pending && state.problem ? payfastProblemText(state.problem) : null;
  const errorOn = (name: FieldName) => (problem?.field?.name === name ? problem.field.text : null);

  return (
    <>
      {problem ? (
        <div role="alert" className={`${styles.notice} ${styles.noticeBad}`}>
          <SMIcon name="error" />
          <div className={styles.noticeText}>
            <span className={styles.noticeTitle}>{problem.title}</span>
            <span className={styles.noticeLine}>{problem.text}</span>
          </div>
        </div>
      ) : null}
      <Panel title="Your PayFast details" labelledBy="payfast-details">
        <form {...formProps} style={{ display: "contents" }}>
          {pending ? null : <p className={styles.lead}>Find these on PayFast under Settings, then Integration. Keep them private.</p>}
          <Field label="Merchant ID" name="merchantId" type="text" mono placeholder="e.g. 10012345" defaultValue={state.merchantId} error={errorOn("merchantId")} />
          <Field
            label="Merchant key"
            name="merchantKey"
            type="text"
            mono
            placeholder="e.g. 46f0cd694581a"
            defaultValue={state.merchantKey}
            error={errorOn("merchantKey")}
            hint={pending || problem ? undefined : "PayFast only checks this key when a shopper pays, so copy it exactly."}
          />
          <Field
            label="Passphrase"
            name="passphrase"
            type="password"
            error={errorOn("passphrase")}
            hint="The passphrase you set on PayFast. Kgosi stores it encrypted."
          />
          {pending ? (
            <>
              <div role="status" className={styles.checking}>
                <SMIcon name="progress_activity" color="#A8874A" />
                Checking with PayFast. This takes a few seconds.
              </div>
              <div className={styles.actions}>
                <button type="button" disabled aria-disabled="true" className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`}>
                  Continue when done
                </button>
              </div>
            </>
          ) : (
            <div className={styles.actions}>
              <button type="submit" className={`${ownerStyles.btn} ${ownerStyles.btnMain}`}>
                {problem ? "Check again" : "Check and link"}
              </button>
              <a href={cancelHref} className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`}>
                Cancel
              </a>
            </div>
          )}
        </form>
      </Panel>
    </>
  );
}

function Field({
  label,
  name,
  type,
  mono,
  placeholder,
  defaultValue,
  error,
  hint,
}: {
  label: string;
  name: FieldName;
  type: "text" | "password";
  mono?: boolean;
  placeholder?: string;
  defaultValue?: string;
  error: string | null;
  hint?: string;
}) {
  const cls = [styles.input, styles.inputBad, mono ? styles.mono : ""].filter(Boolean).join(" ");
  return (
    <label className={styles.field}>
      {label}
      <input
        type={type}
        name={name}
        defaultValue={defaultValue}
        placeholder={placeholder}
        required
        inputMode={name === "merchantId" ? "numeric" : undefined}
        autoComplete={type === "password" ? "new-password" : "off"}
        spellCheck={false}
        maxLength={name === "passphrase" ? 100 : 40}
        aria-invalid={error ? "true" : undefined}
        className={cls}
      />
      {error ? (
        <span role="alert" className={styles.fieldError}>
          <SMIcon name="error" size={16} />
          {error}
        </span>
      ) : null}
      {hint ? <span className={styles.hint}>{hint}</span> : null}
    </label>
  );
}
