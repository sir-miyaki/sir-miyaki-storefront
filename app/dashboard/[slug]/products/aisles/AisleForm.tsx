"use client";
// One aisle or category (CT-edit, phone and computer): its name, icon,
// sub-aisles, whether it shows in the store's bar, and which products sit in
// it. Save goes on to CT-saved; a failed save keeps what was typed.
import { useActionState, useState } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import type { AisleWords } from "@/lib/dashboard/aisle-words";
import type { FormState } from "@/lib/dashboard/forms";
import styles from "./Aisles.module.css";

export interface AisleFormProduct {
  id: string;
  name: string;
  /** "· Fruit" for one in this aisle, "· in Pantry" for one in another. */
  note: string;
  inThis: boolean;
}

export interface AisleFormProps {
  words: Pick<AisleWords, "single" | "subs" | "sub" | "showInBar" | "productsTitle" | "productsLead" | "save">;
  name: string;
  icon: string;
  icons: string[];
  subs: string[];
  showInBar: boolean;
  products: AisleFormProduct[];
  cancelHref: string;
  maxName: number;
  action: (prev: FormState, form: FormData) => Promise<FormState>;
}

export function AisleForm({ words, name, icon, icons, subs: firstSubs, showInBar, products, cancelHref, maxName, action }: AisleFormProps) {
  const [state, formAction, pending] = useActionState(action, {});
  const [subs, setSubs] = useState(firstSubs);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const e = state.ok === false ? (state.errors ?? {}) : {};
  const typedName = state.ok === false && state.values?.name !== undefined ? state.values.name : name;

  const addSub = () => {
    const s = draft.trim();
    if (s && !subs.some((x) => x.toLowerCase() === s.toLowerCase())) setSubs([...subs, s]);
    setDraft("");
    setAdding(false);
  };

  return (
    <form action={formAction} className={styles.form} noValidate>
      {state.ok === false && state.message ? (
        <div role="alert" className={styles.banner}>
          <SMIcon name="error" />
          <span>{state.message}</span>
        </div>
      ) : null}
      <div className={styles.pair}>
        <section className={styles.panel} aria-labelledby="group-panel">
          <div className={styles.panelHead}>
            <h2 id="group-panel" className={styles.h2}>
              {words.single}
            </h2>
          </div>
          <div className={styles.fields}>
            <label className={styles.field}>
              <span className={styles.fieldKick}>Name</span>
              <input
                name="name"
                defaultValue={typedName}
                maxLength={maxName}
                required
                aria-invalid={e.name ? true : undefined}
                className={`${styles.input}${e.name ? ` ${styles.bad}` : ""}`}
              />
              {e.name ? (
                <span role="alert" className={styles.error}>
                  <SMIcon name="error" size={16} />
                  {e.name}
                </span>
              ) : null}
            </label>
            <fieldset className={`${styles.field} ${styles.iconSet}`}>
              <legend className={`${styles.fieldKick} ${styles.legend}`}>
                Icon
              </legend>
              <span className={styles.icons}>
                {icons.map((i) => (
                  <label key={i} className={styles.iconChoice}>
                    <input type="radio" name="icon" value={i} defaultChecked={i === icon} className={styles.iconInput} aria-label={i.replace(/_/g, " ")} />
                    <span className={styles.iconBox} aria-hidden="true">
                      <SMIcon name={i} />
                    </span>
                  </label>
                ))}
              </span>
            </fieldset>
            <div className={`${styles.field} ${styles.subsField}`}>
              <span className={styles.fieldKick} id="subs-label">
                {words.subs}
              </span>
              <input type="hidden" name="subs" value={subs.join("\n")} />
              <div className={styles.chips} role="group" aria-labelledby="subs-label">
                {subs.map((s) => (
                  <span key={s} className={styles.chip}>
                    {s}
                    <button type="button" className={styles.chipX} aria-label={`Remove ${s}`} onClick={() => setSubs(subs.filter((x) => x !== s))}>
                      <SMIcon name="close" size={16} />
                    </button>
                  </span>
                ))}
                {adding ? (
                  <input
                    autoFocus
                    aria-label={`New ${words.sub.toLowerCase()}`}
                    className={styles.chipInput}
                    value={draft}
                    maxLength={maxName}
                    onChange={(ev) => setDraft(ev.target.value)}
                    onBlur={addSub}
                    onKeyDown={(ev) => {
                      if (ev.key === "Enter") {
                        ev.preventDefault();
                        addSub();
                      } else if (ev.key === "Escape") {
                        setDraft("");
                        setAdding(false);
                      }
                    }}
                  />
                ) : (
                  <button type="button" className={styles.chipAdd} onClick={() => setAdding(true)}>
                    <SMIcon name="add" size={16} />
                    Add
                  </button>
                )}
              </div>
              {e.subs ? (
                <span role="alert" className={styles.error}>
                  <SMIcon name="error" size={16} />
                  {e.subs}
                </span>
              ) : null}
            </div>
            <label className={styles.check}>
              <input type="checkbox" name="showInBar" defaultChecked={showInBar} className={styles.checkInput} />
              <span className={styles.box} aria-hidden="true">
                <SMIcon name="check" size={16} />
              </span>
              <span>{words.showInBar}</span>
            </label>
          </div>
        </section>
        <section className={styles.panel} aria-labelledby="group-products">
          <div className={styles.panelHead}>
            <h2 id="group-products" className={styles.h2}>
              {words.productsTitle}
            </h2>
            <p className={styles.panelLead}>{words.productsLead}</p>
          </div>
          <div>
            {products.map((p) => (
              <label key={p.id} className={styles.check}>
                <input type="checkbox" name="product" value={p.id} defaultChecked={p.inThis} className={styles.checkInput} />
                <span className={styles.box} aria-hidden="true">
                  <SMIcon name="check" size={16} />
                </span>
                <span>
                  {p.name}
                  {p.note ? <span className={styles.muted}> {p.note}</span> : null}
                </span>
              </label>
            ))}
          </div>
        </section>
      </div>
      <div className={styles.actions}>
        <button type="submit" disabled={pending} className={`${styles.btn} ${styles.btnMain}`}>
          <SMIcon name="check" />
          {words.save}
        </button>
        <a className={`${styles.btn} ${styles.btnQuiet}`} href={cancelHref}>
          Cancel
        </a>
      </div>
    </form>
  );
}
