"use client";
// Settings > Delivery (OS-delivery, phone and computer).
import type { FormState } from "@/lib/dashboard/forms";
import { Banner, CollectionRow, Field, Panel, SettingsForm } from "../details/ui";

export interface DeliveryFormProps {
  saved: { delivery: string; freeFrom: string };
  cancelHref: string;
  action: (prev: FormState, form: FormData) => Promise<FormState>;
}

export function DeliveryForm({ saved, cancelHref, action }: DeliveryFormProps) {
  return (
    <SettingsForm action={action} cancelHref={cancelHref}>
      {(state) => {
        const v = state.ok === false && state.values ? { ...saved, ...state.values } : saved;
        const e = state.ok === false ? (state.errors ?? {}) : {};
        return (
          <>
            <Panel
              title="Delivery"
              lead="Shoppers see this fee at checkout."
              banner={state.ok === false && state.message ? <Banner line={state.message} /> : undefined}
            >
              <Field label="Delivery fee" name="delivery" value={v.delivery} error={e.delivery} mono maxLength={20} hint="What shoppers pay for delivery on each order." />
              <Field
                label="Free delivery from"
                name="freeFrom"
                value={v.freeFrom}
                error={e.freeFrom}
                mono
                maxLength={20}
                hint="Optional. Orders worth this much or more get free delivery. Leave it empty to always charge the fee."
              />
            </Panel>
            <Panel title="Collection from your store">
              {/* "Set up collection" goes to OC-settings (step 11), not built yet,
                  and there's no older page for it, so it stays hidden for now. */}
              <CollectionRow />
            </Panel>
          </>
        );
      }}
    </SettingsForm>
  );
}
