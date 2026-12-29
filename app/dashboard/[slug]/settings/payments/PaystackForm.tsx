"use client";
// "Your Paystack details" (PS-form), with PS-checking while Paystack checks
// the keys and PS-error when it doesn't accept them. The secret key is never
// sent back to the browser: after a failed check its box is empty again.
import { useServerForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import { Panel, ownerStyles } from "@/components/owner/OwnerPage";
import type { LinkFormState } from "@/lib/dashboard/payments-form";
import { problemText } from "@/lib/dashboard/payments-words";
import { CopyLink } from "./CopyLink";
import styles from "./Payments.module.css";

export function PaystackForm({
  action,
  webhookUrl,
  cancelHref,
  publicKey,
  notice,
}: {
  action: (prev: LinkFormState, form: FormData) => Promise<LinkFormState>;
  webhookUrl: string;
  cancelHref: string;
  publicKey: string;
  /** PS-form-reenter's amber banner, shown until a check fails. */
  notice?: { title: string; text: string };
}) {
  const { state, pending, formProps } = useServerForm(action, { publicKey });
  // While a new check runs (PS-checking), the last error is gone.
  const problem = !pending && state.problem ? problemText(state.problem) : null;
  const errorOn = (name: "publicKey" | "secretKey") => (problem?.field?.name === name ? problem.field.text : null);

  return (
    <>
      {problem ? (
        <div role="status" className={`${styles.notice} ${styles.noticeBad}`}>
          <SMIcon name="error" />
          <div className={styles.noticeText}>
            <span className={styles.noticeTitle}>{problem.title}</span>
            <span className={styles.noticeLine}>{problem.text}</span>
          </div>
        </div>
      ) : notice ? (
        <div role="status" className={`${styles.notice} ${styles.noticeWarn}`}>
          <SMIcon name="warning" />
          <div className={styles.noticeText}>
            <span className={styles.noticeTitle}>{notice.title}</span>
            <span className={styles.noticeLine}>{notice.text}</span>
          </div>
        </div>
      ) : null}
      <Panel title="Your Paystack details" labelledBy="paystack-details">
        <form {...formProps} style={{ display: "contents" }}>
          <p className={styles.lead}>Find these on Paystack under Settings, then API Keys &amp; Webhooks. Keep the secret key private.</p>
          <Field
            label="Public key"
            name="publicKey"
            type="text"
            mono
            defaultValue={state.publicKey}
            error={errorOn("publicKey")}
            hint="Starts with pk_test_ for testing or pk_live_ for real payments."
          />
          <Field
            label="Secret key"
            name="secretKey"
            type="password"
            error={errorOn("secretKey")}
            hint="Starts with sk_test_ or sk_live_. Kgosi stores it encrypted."
          />
          <CopyLink url={webhookUrl} />
          {pending ? (
            <>
              <div role="status" className={styles.checking}>
                <SMIcon name="progress_activity" />
                Checking with Paystack. This takes a few seconds.
              </div>
              <div className={styles.actions}>
                <button type="button" disabled aria-disabled="true" className={`${ownerStyles.btn} ${ownerStyles.btnMain}`}>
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
  defaultValue,
  error,
  hint,
}: {
  label: string;
  name: string;
  type: "text" | "password";
  mono?: boolean;
  defaultValue?: string;
  error: string | null;
  hint: string;
}) {
  return (
    <label className={styles.field}>
      {label}
      <input
        type={type}
        name={name}
        defaultValue={defaultValue}
        required
        autoComplete={type === "password" ? "new-password" : "off"}
        spellCheck={false}
        maxLength={200}
        aria-invalid={error ? "true" : undefined}
        className={mono ? `${styles.input} ${styles.mono}` : styles.input}
      />
      {error ? (
        <span className={styles.fieldError}>
          <SMIcon name="error" />
          {error}
        </span>
      ) : null}
      <span className={styles.hint}>{hint}</span>
    </label>
  );
}
