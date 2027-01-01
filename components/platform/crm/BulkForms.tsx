"use client";
// The steps behind Stores' bar for selected rows: Add tag and Email owners.
// No drawing shows these dialogs, so they reuse CI-email's dialog as a plain
// stand-in (listed in the step 18 report).
import { SMIcon } from "@/components/ui/SMIcon";
import { useRemountKey } from "@/components/platform/useRemountKey";
import { useServerForm } from "@/components/platform/serverForm";
import type { BulkEmailState, BulkTagState } from "@/lib/crm/form-states";
import { bulkEmailAction, bulkTagAction } from "@/app/crm/stores/bulk/actions";
import styles from "./crm.module.css";

export interface BulkStore {
  id: string;
  name: string;
}

function Dialog({ title, closeHref, children }: { title: string; closeHref: string; children: React.ReactNode }) {
  return (
    <div className={styles.scrim}>
      <div role="dialog" aria-modal="true" aria-label={title} className={styles.dialog}>
        <div className={styles.dialogHead}>
          <h2 className={styles.dialogH2}>{title}</h2>
          <a href={closeHref} aria-label="Close" className={styles.close}>
            <SMIcon name="close" />
          </a>
        </div>
        {children}
      </div>
    </div>
  );
}

function Failed({ error }: { error: string }) {
  return (
    <div role="alert" className={styles.alert}>
      <SMIcon name="error" />
      <div className={styles.alertText}>
        <span className={styles.alertTitle}>Nothing was changed</span>
        <span className={styles.alertBody}>{error}</span>
      </div>
    </div>
  );
}

const names = (stores: BulkStore[]) => stores.map((s) => s.name).join(", ");

export function BulkTagForm({ stores, tags, closeHref }: { stores: BulkStore[]; tags: ReadonlyArray<{ id: string; label: string }>; closeHref: string }) {
  const { state, pending, formProps } = useServerForm(bulkTagAction, { status: "idle" } as BulkTagState);
  return (
    <Dialog title="Add tag" closeHref={closeHref}>
      {state.status === "error" ? <Failed error={state.error} /> : null}
      <form {...formProps} className={styles.dialogForm}>
        {stores.map((s) => (
          <input key={s.id} type="hidden" name="id" value={s.id} />
        ))}
        <label className={styles.field}>
          Stores
          <input type="text" value={names(stores)} readOnly className={styles.input} />
        </label>
        <label className={styles.field}>
          Tag
          <select name="tag" required defaultValue={tags[0]?.id} className={styles.input}>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <div className={styles.dialogBtns}>
          <button type="submit" disabled={pending} className={`${styles.btn} ${styles.btnMain}`}>
            Add tag
          </button>
          <a href={closeHref} className={styles.btn}>
            Cancel
          </a>
        </div>
      </form>
    </Dialog>
  );
}

export function BulkEmailForm({ stores, closeHref, subjectMax, messageMax }: { stores: BulkStore[]; closeHref: string; subjectMax: number; messageMax: number }) {
  const { state, pending, formProps } = useServerForm(bulkEmailAction, { status: "idle" } as BulkEmailState);
  const key = useRemountKey(state);
  const subject = state.status === "idle" ? "" : state.subject;
  const message = state.status === "idle" ? "" : state.message;
  return (
    <Dialog title="Email owners" closeHref={closeHref}>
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
        {stores.map((s) => (
          <input key={s.id} type="hidden" name="id" value={s.id} />
        ))}
        <label className={styles.field}>
          To
          <input type="text" value={`The owners of ${names(stores)}`} readOnly className={styles.input} />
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
        <p className={styles.dialogNote}>Sent from Kgosi support. Each email is saved on its store&apos;s profile.</p>
        <div className={styles.dialogBtns}>
          <button type="submit" disabled={pending} className={`${styles.btn} ${styles.btnMain}`}>
            Send email
          </button>
          <a href={closeHref} className={styles.btn}>
            Cancel
          </a>
        </div>
      </form>
    </Dialog>
  );
}
