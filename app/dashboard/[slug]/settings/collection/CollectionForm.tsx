"use client";
// OC-settings (the form) and OC-settings-saved (after a good save: the note,
// the saved values and Back to settings), phone and computer. Not drawn: a
// refused save keeps what was typed, with a plain line under each field.
import { useServerForm } from "@/components/platform/serverForm";
import { ownerStyles as o } from "@/components/owner/OwnerPage";
import { SMIcon } from "@/components/ui/SMIcon";
import type { FormState } from "@/lib/dashboard/forms";
import type { CollectionView } from "@/lib/dashboard/collection";
import styles from "./Collection.module.css";

const MAX = { collectionWhere: 200, collectionWhen: 120, collectionReadyIn: 60 };

function Field({ label, name, value, hint, error, readOnly }: { label: string; name: keyof typeof MAX; value: string; hint?: string; error?: string; readOnly: boolean }) {
  const id = `oc-${name}`;
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        name={readOnly ? undefined : name}
        defaultValue={value}
        readOnly={readOnly}
        maxLength={MAX[name]}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        className={`${styles.input}${error ? ` ${styles.bad}` : ""}`}
      />
      {hint ? <span className={styles.hint}>{hint}</span> : null}
      {error ? (
        <span id={`${id}-err`} role="alert" className={styles.error}>
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function CollectionForm({
  saved,
  showSaved,
  backHref,
  action,
}: {
  saved: CollectionView;
  showSaved: boolean;
  backHref: string;
  action: (prev: FormState, form: FormData) => Promise<FormState>;
}) {
  const { state, pending, formProps } = useServerForm<FormState>(action, {});
  const failed = state.ok === false;
  const e = failed ? (state.errors ?? {}) : {};
  const sent = failed && state.values ? state.values : null;
  const v = sent
    ? {
        collectionOn: sent.collectionOn !== undefined,
        collectionWhere: sent.collectionWhere ?? "",
        collectionWhen: sent.collectionWhen ?? "",
        collectionReadyIn: sent.collectionReadyIn ?? "",
      }
    : saved;
  const done = showSaved && !failed;
  return (
    <>
      {done ? (
        <div role="status" className={styles.done}>
          <span className={styles.doneIcon}>
            <SMIcon name="check_circle" />
          </span>
          <span>Saved. Shoppers can now choose to collect their order from you at checkout.</span>
        </div>
      ) : null}
      <div className={styles.head}>
        <span className={styles.kick}>Settings · Delivery and collection</span>
        <h1 className={styles.title}>Collection from your store</h1>
        <p className={styles.lead}>Let shoppers pick up their order from you instead of paying for delivery.</p>
      </div>
      <form {...formProps} className={styles.form} noValidate>
        {failed && state.message && !state.errors ? (
          <p role="alert" className={styles.error}>
            {state.message}
          </p>
        ) : null}
        <section className={styles.panel} aria-labelledby="oc-h">
          <div className={styles.panelHead}>
            <h2 id="oc-h" className={styles.h2}>
              Collection
            </h2>
            <p className={styles.panelLead}>Collection is free for shoppers. Delivery stays available too.</p>
          </div>
          <div className={styles.fields}>
            <label className={styles.check}>
              <input type="checkbox" name="collectionOn" defaultChecked={v.collectionOn} disabled={done} className={styles.checkInput} />
              <span className={styles.box}>
                <SMIcon name="check" size={16} />
              </span>
              <span>Shoppers can collect orders from me</span>
            </label>
            <Field label="Collection address" name="collectionWhere" value={v.collectionWhere} hint="Shoppers see this at checkout and in their emails." error={e.collectionWhere} readOnly={done} />
            <Field label="Times you’re open for collection" name="collectionWhen" value={v.collectionWhen} error={e.collectionWhen} readOnly={done} />
            <Field
              label="Usually ready in"
              name="collectionReadyIn"
              value={v.collectionReadyIn}
              hint="Shoppers see this at checkout. You still tell them when each order is ready."
              error={e.collectionReadyIn}
              readOnly={done}
            />
          </div>
        </section>
        <div className={styles.actions}>
          {done ? (
            <a href={backHref} className={`${o.btn} ${o.btnQuiet}`}>
              Back to settings
            </a>
          ) : (
            <>
              <button type="submit" disabled={pending} className={`${o.btn} ${o.btnMain}`}>
                Save
              </button>
              <a href={backHref} className={`${o.btn} ${o.btnQuiet}`}>
                Cancel
              </a>
            </>
          )}
        </div>
      </form>
    </>
  );
}
