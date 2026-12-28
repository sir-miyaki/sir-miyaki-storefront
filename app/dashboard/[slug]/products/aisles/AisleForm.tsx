"use client";
// One aisle or category (CT-edit, phone and computer): its name, icon,
// sub-aisles, whether it shows in the store's bar, and which products sit in
// it. Save goes on to CT-saved; a failed save keeps what was typed.
import { useState } from "react";
import { useServerForm } from "@/components/platform/serverForm";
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
  words: Pick<AisleWords, "single" | "subs" | "sub" | "showInBar" | "productsTitle" | "productsLead" | "save" | "namePlaceholder" | "notSaved" | "delete">;
  /** CT-new: the name hint and the sub-aisle typing box with its Add button. */
  isNew?: boolean;
  /** CT-edit's "Delete aisle" (opens CT-delete); none on CT-new. */
  deleteHref?: string;
  name: string;
  icon: string;
  icons: string[];
  subs: string[];
  showInBar: boolean;
  products: AisleFormProduct[];
  cancelHref: string;
  maxName: number;
  action: (prev: FormState, form: FormData) => Promise<FormState | { target: string }>;
}

export function AisleForm({ words, name, icon, icons, subs: firstSubs, showInBar, products, cancelHref, maxName, action, isNew = false, deleteHref }: AisleFormProps) {
  const { state, pending, formProps } = useServerForm<FormState>(action, {});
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
    <form {...formProps} className={styles.form} noValidate>
      {state.ok === false && state.message ? (
        <div role="alert" className={styles.banner}>
          <SMIcon name="error" />
          <div className={styles.bannerText}>
            <span className={styles.bannerTitle}>{words.notSaved}</span>
            <span className={styles.bannerBody}>{state.message}</span>
          </div>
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
                placeholder={isNew ? words.namePlaceholder : undefined}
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
              <span className={`${styles.icons} ${styles.iconsWrap}`}>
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
              {subs.length > 0 || !isNew ? (
                <div className={styles.chips} role="group" aria-labelledby="subs-label">
                  {subs.map((s) => (
                    <span key={s} className={styles.chip}>
                      {s}
                      <button type="button" className={styles.chipX} aria-label={`Remove ${s}`} onClick={() => setSubs(subs.filter((x) => x !== s))}>
                        <SMIcon name="close" size={16} />
                      </button>
                    </span>
                  ))}
                  {isNew ? null : adding ? (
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
              ) : null}
              {isNew ? (
                // CT-new: a box to type a sub-aisle and an Add button. Without
                // scripts, what is typed is sent with the form (newSub).
                <div className={styles.subRow}>
                  <label className={styles.subBoxLabel}>
                    <span className={styles.srOnly}>New {words.sub.toLowerCase()}</span>
                    <input
                      name="newSub"
                      className={styles.subBox}
                      value={draft}
                      maxLength={maxName}
                      onChange={(ev) => setDraft(ev.target.value)}
                      onKeyDown={(ev) => {
                        if (ev.key === "Enter") {
                          ev.preventDefault();
                          addSub();
                        }
                      }}
                    />
                  </label>
                  <button type="button" className={`${styles.btn} ${styles.btnQuiet}`} onClick={addSub}>
                    <SMIcon name="add" />
                    Add
                  </button>
                </div>
              ) : null}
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
        {deleteHref ? (
          <a className={`${styles.btn} ${styles.btnDanger}`} href={deleteHref}>
            <SMIcon name="delete" />
            {words.delete}
          </a>
        ) : null}
      </div>
    </form>
  );
}
