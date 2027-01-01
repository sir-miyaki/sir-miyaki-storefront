"use client";
// CF-credit: give credit off the next plan charge, or record a refund of one
// plan charge of the last 30 days. Nothing here moves money: the CRM records
// it, and the money goes back on PayFast's own site.
import { useState } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import { useRemountKey } from "@/components/platform/useRemountKey";
import { useServerForm } from "@/components/platform/serverForm";
import type { CreditFormState } from "@/lib/crm/form-states";
import { giveCreditAction } from "@/app/crm/stores/[id]/actions";
import styles from "./crm.module.css";

const initial: CreditFormState = { status: "idle" };

export function CreditForm({
  storeId,
  closeHref,
  start,
  monthAmount,
  payments,
}: {
  storeId: string;
  closeHref: string;
  start: "credit" | "refund";
  monthAmount: string;
  /** The plan charges of the last 30 days a refund can be for. */
  payments: { number: string; label: string; amount: string }[];
}) {
  const { state, pending, formProps } = useServerForm(giveCreditAction, initial);
  const key = useRemountKey(state);
  const v = state.status === "error" ? state.values : null;
  const [kind, setKind] = useState<"credit" | "refund">(v?.kind ?? start);
  const [amount, setAmount] = useState(v?.amount ?? (start === "refund" && payments[0] ? payments[0].amount : monthAmount));
  const [email, setEmail] = useState(v ? v.email : true);
  const shown = amount.trim() || "R0";
  return (
    <div className={styles.scrim}>
      <div role="dialog" aria-modal="true" aria-label="Give credit or refund" className={`${styles.dialog} ${styles.dialogNarrow}`}>
        <div className={styles.dialogHead}>
          <h2 className={styles.dialogH2}>Give credit or refund</h2>
          <a href={closeHref} aria-label="Close" className={styles.close}>
            <SMIcon name="close" />
          </a>
        </div>
        {state.status === "error" ? (
          <div role="alert" className={styles.alert}>
            <SMIcon name="error" />
            <div className={styles.alertText}>
              <span className={styles.alertBody}>{state.error}</span>
            </div>
          </div>
        ) : null}
        <form key={key} {...formProps} className={styles.dialogForm}>
          <input type="hidden" name="storeId" value={storeId} />
          <label className={styles.choice}>
            <input type="radio" name="kind" value="credit" checked={kind === "credit"} onChange={() => setKind("credit")} className={styles.hiddenInput} />
            {kind === "credit" ? <SMIcon name="radio_button_checked" color="#1F4D3A" fill /> : <SMIcon name="radio_button_unchecked" color="#1F4D3A" />}
            <span className={styles.choiceText}>
              <span className={styles.choiceTitle}>Give credit</span>
              <span className={styles.choiceBody}>Takes this amount off the store&apos;s next plan charge.</span>
            </span>
          </label>
          <label className={styles.choice}>
            <input type="radio" name="kind" value="refund" checked={kind === "refund"} onChange={() => setKind("refund")} disabled={payments.length === 0} className={styles.hiddenInput} />
            {kind === "refund" ? <SMIcon name="radio_button_checked" color="#1F4D3A" fill /> : <SMIcon name="radio_button_unchecked" color="#1F4D3A" />}
            <span className={styles.choiceText}>
              <span className={styles.choiceTitle}>Refund a charge</span>
              <span className={styles.choiceBody}>Sends money back to the owner&apos;s card through PayFast. Only for charges in the last 30 days.</span>
            </span>
          </label>
          {kind === "refund" && payments.length > 0 ? (
            <label className={styles.field}>
              Charge
              <select name="payment" defaultValue={v?.payment || payments[0].number} className={styles.input}>
                {payments.map((p) => (
                  <option key={p.number} value={p.number}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className={styles.field}>
            Amount
            <input type="text" name="amount" value={amount} onChange={(e) => setAmount(e.target.value)} required maxLength={20} inputMode="decimal" className={`${styles.input} ${styles.amount}`} />
            <span className={styles.hintSmall}>No more than one month&apos;s plan.</span>
          </label>
          <label className={styles.field}>
            Reason, kept in the audit log
            <textarea name="reason" rows={4} defaultValue={v?.reason ?? ""} required maxLength={500} className={`${styles.input} ${styles.reason}`} />
          </label>
          {kind === "refund" ? (
            <label className={styles.check}>
              <input type="checkbox" name="email" checked={email} onChange={(e) => setEmail(e.target.checked)} className={styles.hiddenInput} />
              {email ? <SMIcon name="check_box" color="#1F4D3A" fill /> : <SMIcon name="check_box_outline_blank" color="#1F4D3A" />}
              <span>Email the owner about this</span>
            </label>
          ) : null}
          <div className={styles.dialogBtns}>
            <button type="submit" disabled={pending} className={`${styles.btn} ${styles.btnMain}`}>
              {kind === "credit" ? `Give ${shown} credit` : `Refund ${shown}`}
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
