"use client";
// CI-email and CI-email-failed: the staff member's subject and message to the
// store's owner. When the email can't be queued the words stay in the form,
// under the red "Email not sent" box, as drawn.
import { SMIcon } from "@/components/ui/SMIcon";
import { useRemountKey } from "@/components/platform/useRemountKey";
import { useServerForm } from "@/components/platform/serverForm";
import type { EmailFormState } from "@/lib/crm/form-states";
import { emailOwnerAction } from "@/app/crm/stores/[id]/actions";
import styles from "./crm.module.css";

const initial: EmailFormState = { status: "idle" };

export function EmailOwnerForm({ storeId, to, closeHref, subjectMax, messageMax }: { storeId: string; to: string; closeHref: string; subjectMax: number; messageMax: number }) {
  const { state, pending, formProps } = useServerForm(emailOwnerAction, initial);
  const key = useRemountKey(state);
  const subject = state.status === "idle" ? "" : state.subject;
  const message = state.status === "idle" ? "" : state.message;
  return (
    <div className={styles.scrim}>
      <div role="dialog" aria-modal="true" aria-label="Email the owner" className={styles.dialog}>
        <div className={styles.dialogHead}>
          <h2 className={styles.dialogH2}>Email the owner</h2>
          <a href={closeHref} aria-label="Close" className={styles.close}>
            <SMIcon name="close" />
          </a>
        </div>
        {state.status === "failed" ? (
          <div role="alert" className={styles.alert}>
            <SMIcon name="error" />
            <div className={styles.alertText}>
              <span className={styles.alertTitle}>Email not sent</span>
              <span className={styles.alertBody}>{state.error ?? "Kgosi couldn't reach the mail service. Your message is kept here. Try again in a minute."}</span>
            </div>
          </div>
        ) : null}
        <form key={key} {...formProps} className={styles.dialogForm}>
          <input type="hidden" name="storeId" value={storeId} />
          <label className={styles.field}>
            To
            <input type="text" value={to} readOnly className={styles.input} />
          </label>
          <label className={styles.field}>
            Subject
            <input type="text" name="subject" defaultValue={subject} required maxLength={subjectMax} className={styles.input} aria-invalid={state.status === "invalid" && state.field === "subject" ? true : undefined} />
            {state.status === "invalid" && state.field === "subject" ? <span className={styles.fieldError}>{state.error}</span> : null}
          </label>
          <label className={`${styles.field} ${styles.fieldPlain}`}>
            Message
            <textarea name="message" rows={5} defaultValue={message} required maxLength={messageMax} className={`${styles.input} ${styles.textarea}`} aria-invalid={state.status === "invalid" && state.field === "message" ? true : undefined} />
            {state.status === "invalid" && state.field === "message" ? <span className={styles.fieldError}>{state.error}</span> : null}
          </label>
          <p className={styles.dialogNote}>Sent from Kgosi support. The email is saved on this profile.</p>
          <div className={styles.dialogBtns}>
            <button type="submit" disabled={pending} className={`${styles.btn} ${styles.btnMain}`}>
              Send email
            </button>
            <a href={closeHref} className={styles.btn}>
              Cancel
            </a>
          </div>
        </form>
      </div>
    </div>
  );
}
