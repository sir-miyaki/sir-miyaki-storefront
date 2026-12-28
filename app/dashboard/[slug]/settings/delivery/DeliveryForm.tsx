"use client";
// Settings > Delivery: the approved 18 Dec main-canvas screens OS-delivery and
// OS-delivery-saved, with OS-delivery-error (design file 3, 28 Dec), phone and
// computer, OS-delivery-collect-error and OS-delivery-nocollect (28 Dec).
import type { FormState } from "@/lib/dashboard/forms";
import { checkoutLines, type DeliveryView } from "@/lib/dashboard/delivery-lines";
import styles from "../details/Details.module.css";
import { Banner, CheckRow, Field, FieldGrid, Lines, Note, Panel, SettingsForm } from "../details/ui";

export interface DeliveryFormProps {
  saved: DeliveryView;
  /** Back from a good save (?saved=1). */
  showSaved?: boolean;
  action: (prev: FormState, form: FormData) => Promise<FormState>;
}

export function DeliveryForm({ saved, showSaved, action }: DeliveryFormProps) {
  return (
    <SettingsForm action={action} submitLabel="Save delivery" showSaved={showSaved} savedNote="Delivery saved. Checkout shows the new fee now.">
      {(state) => {
        const failed = state.ok === false && state.values;
        // An unticked box sends nothing, so a failed save reads it from what was sent.
        const v: DeliveryView = failed ? { ...saved, ...state.values, collectionOn: state.values?.collectionOn ?? "" } : saved;
        const e = state.ok === false ? (state.errors ?? {}) : {};
        return (
          <>
            {state.ok === false && state.message ? <Banner title="Delivery wasn’t saved" line={state.message} /> : null}
            <Panel title="Delivery" lead="What shoppers pay to get their order.">
              <FieldGrid>
                <Field
                  label="Delivery fee (rand)"
                  name="delivery"
                  value={v.delivery}
                  error={e.delivery}
                  mono
                  maxLength={20}
                  hint={e.delivery ? undefined : "One fee for the whole of South Africa."}
                />
                <Field
                  label="Free delivery from (rand)"
                  name="freeFrom"
                  value={v.freeFrom}
                  error={e.freeFrom}
                  mono
                  maxLength={20}
                  hint={e.freeFrom ? undefined : "Leave empty for no free delivery."}
                />
              </FieldGrid>
              <Field label="Delivery time shown to shoppers" name="deliveryTime" value={v.deliveryTime} error={e.deliveryTime} maxLength={80} />
            </Panel>
            <Panel title="Collection" lead="Let shoppers collect for free.">
              {/* OS-delivery-nocollect: with the box unticked, where, when and the
                  note hide (CSS only, so it works without scripts). */}
              <div className={styles.collect}>
                <CheckRow label="Shoppers can collect their order" name="collectionOn" checked={v.collectionOn !== ""} />
                <div className={styles.collectFields}>
                  <FieldGrid>
                    <Field label="Where" name="collectionWhere" value={v.collectionWhere} error={e.collectionWhere} maxLength={200} />
                    <Field label="When" name="collectionWhen" value={v.collectionWhen} error={e.collectionWhen} maxLength={120} />
                  </FieldGrid>
                  <Note>Shoppers see this address only after they pay.</Note>
                </div>
              </div>
            </Panel>
            <Panel title="What shoppers see at checkout">
              <Lines rows={checkoutLines(saved)} />
            </Panel>
          </>
        );
      }}
    </SettingsForm>
  );
}
