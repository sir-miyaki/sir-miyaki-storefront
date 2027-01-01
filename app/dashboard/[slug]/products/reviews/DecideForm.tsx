"use client";
// RV-one's two panels (what the shopper wrote, the optional reply), its two
// buttons and the line under them, in one form. Values as drawn.
import type { ReactNode } from "react";
import { useServerForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import { REVIEW_MAX, REVIEW_WORDS as W } from "@/lib/shop/review-words";
import type { DecideState } from "./actions";
import aisles from "../aisles/Aisles.module.css";
import styles from "./Reviews.module.css";

type Act = (prev: DecideState, form: FormData) => Promise<DecideState | { target: string }>;

export function DecideForm({ action, wrote, wroteTitle, note }: { action: Act; wrote: ReactNode; wroteTitle: string; note: string }) {
  const { state, pending, formProps } = useServerForm(action, { error: null, reply: "" });
  return (
    <form {...formProps} className={aisles.form} noValidate>
      <div className={aisles.pair}>
        <section className={aisles.panel} aria-labelledby="review-wrote">
          <div className={aisles.panelHead}>
            <h2 id="review-wrote" className={aisles.h2}>
              {wroteTitle}
            </h2>
          </div>
          {wrote}
        </section>
        <section className={aisles.panel} aria-labelledby="review-reply">
          <div className={aisles.panelHead}>
            <h2 id="review-reply" className={aisles.h2}>
              {W.replyTitle}
            </h2>
          </div>
          <div className={styles.what}>
            <label className={styles.label}>
              <span className={aisles.fieldKick}>{W.replyLabel}</span>
              <input
                key={state.reply}
                name="reply"
                defaultValue={state.reply}
                maxLength={REVIEW_MAX.reply}
                aria-invalid={state.error ? true : undefined}
                aria-describedby={state.error ? "reply-error" : undefined}
                className={state.error ? `${aisles.input} ${aisles.bad}` : aisles.input}
              />
            </label>
            {state.error ? (
              <span id="reply-error" role="alert" className={styles.error}>
                <SMIcon name="error" size={16} />
                {state.error}
              </span>
            ) : null}
            <p className={styles.para}>{W.replyHint}</p>
          </div>
        </section>
      </div>
      <div className={aisles.actions}>
        <button type="submit" name="do" value="approve" className={`${aisles.btn} ${aisles.btnMain}`} disabled={pending}>
          <SMIcon name="check" />
          {W.approve}
        </button>
        <button type="submit" name="do" value="hide" className={`${aisles.btn} ${aisles.btnQuiet}`} disabled={pending}>
          {W.hide}
        </button>
      </div>
      <p className={styles.note}>{note}</p>
    </form>
  );
}
