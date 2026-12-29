"use client";
// CT-product's two panels: "Where it shows" (aisle, sub-aisle, sold by) and
// "How it shows in lists". The sub-aisle list follows the chosen aisle.
import { useState } from "react";
import { useServerForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import type { FormState } from "@/lib/dashboard/forms";
import styles from "../../aisles/Aisles.module.css";

export interface PlaceGroup {
  id: string;
  name: string;
  subs: { id: string; name: string }[];
}

export function ProductPlaceForm({
  groupLabel,
  subLabel,
  noneLabel,
  soldBy,
  soldByChoices,
  groups,
  categoryId,
  subCategoryId,
  featured,
  cancelHref,
  action,
}: {
  groupLabel: string;
  subLabel: string;
  /** "No aisle": the first choice, for a product in none (approved 28 Dec). */
  noneLabel: string;
  soldBy: string;
  soldByChoices: { value: string; label: string }[];
  groups: PlaceGroup[];
  categoryId: string;
  subCategoryId: string;
  featured: boolean;
  cancelHref: string;
  action: (prev: FormState, form: FormData) => Promise<FormState | { target: string }>;
}) {
  const { state, pending, formProps } = useServerForm<FormState>(action, {});
  const [group, setGroup] = useState(categoryId);
  const subs = groups.find((g) => g.id === group)?.subs ?? [];
  return (
    <form {...formProps} className={styles.form} noValidate>
      {state.ok === false && state.message ? (
        <div role="alert" className={styles.banner}>
          <SMIcon name="error" />
          <span>{state.message}</span>
        </div>
      ) : null}
      <div className={styles.pair}>
        <section className={styles.panel} aria-labelledby="where-it-shows">
          <div className={styles.panelHead}>
            <h2 id="where-it-shows" className={styles.h2}>
              Where it shows
            </h2>
          </div>
          <div className={styles.fields}>
            <label className={styles.field}>
              <span className={styles.fieldKick}>{groupLabel}</span>
              <span className={styles.selectWrap}>
                <select name="categoryId" value={group} onChange={(e) => setGroup(e.target.value)} className={`${styles.input} ${styles.select}`}>
                  <option value="">{noneLabel}</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <span className={styles.selectIcon} aria-hidden="true">
                  <SMIcon name="expand_more" />
                </span>
              </span>
            </label>
            <label className={styles.field}>
              <span className={styles.fieldKick}>{subLabel}</span>
              <span className={styles.selectWrap}>
                <select key={group} name="subCategoryId" defaultValue={group === categoryId ? subCategoryId : ""} className={`${styles.input} ${styles.select}`}>
                  <option value=""></option>
                  {subs.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <span className={styles.selectIcon} aria-hidden="true">
                  <SMIcon name="expand_more" />
                </span>
              </span>
            </label>
            <label className={styles.field}>
              <span className={styles.fieldKick}>Sold by</span>
              <span className={styles.selectWrap}>
                <select name="soldBy" defaultValue={soldBy} className={`${styles.input} ${styles.select}`}>
                  {soldByChoices.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <span className={styles.selectIcon} aria-hidden="true">
                  <SMIcon name="expand_more" />
                </span>
              </span>
              <span className={styles.hint}>Shoppers see the price per kilo or litre when you sell by weight or volume.</span>
            </label>
          </div>
        </section>
        <section className={styles.panel} aria-labelledby="how-it-shows">
          <div className={styles.panelHead}>
            <h2 id="how-it-shows" className={styles.h2}>
              How it shows in lists
            </h2>
          </div>
          <div className={styles.fieldsTight}>
            <p className={styles.para}>
              Every list in your store shows products as a small grid: 2 across on a phone, 6 on a computer, with a square photo. Use a square photo so nothing is cut off.
            </p>
            <label className={styles.check}>
              <input type="checkbox" name="featured" defaultChecked={featured} className={styles.checkInput} />
              <span className={styles.box} aria-hidden="true">
                <SMIcon name="check" size={16} />
              </span>
              <span>Show it on the home page under Popular this week</span>
            </label>
          </div>
        </section>
      </div>
      <div className={styles.actions}>
        <button type="submit" disabled={pending} className={`${styles.btn} ${styles.btnMain}`}>
          <SMIcon name="check" />
          Save product
        </button>
        <a className={`${styles.btn} ${styles.btnQuiet}`} href={cancelHref}>
          Cancel
        </a>
      </div>
    </form>
  );
}
