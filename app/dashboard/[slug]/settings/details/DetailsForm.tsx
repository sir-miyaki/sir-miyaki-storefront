"use client";
// Settings > Store details (OS-details-full, OS-details-saved,
// OS-details-error, phone and computer).
import type { FormState } from "@/lib/dashboard/forms";
import { AreaField, Banner, Field, Panel, SelectField, SettingsForm } from "./ui";

export interface DetailsFormProps {
  saved: Record<string, string>;
  webAddress: string;
  kinds: readonly string[];
  cancelHref: string;
  /** Back from a good save (?saved=1). */
  showSaved?: boolean;
  action: (prev: FormState, form: FormData) => Promise<FormState>;
}

export function DetailsForm({ saved, webAddress, kinds, cancelHref, showSaved, action }: DetailsFormProps) {
  return (
    <SettingsForm action={action} cancelHref={cancelHref} showSaved={showSaved} savedNote="Store details saved">
      {(state) => {
        const v = state.ok === false && state.values ? { ...saved, ...state.values } : saved;
        const e = state.ok === false ? (state.errors ?? {}) : {};
        return (
          <>
            <Panel
              title="Your store"
              lead="Shoppers see these on your store and in their emails."
              banner={state.ok === false && state.message ? <Banner line={state.message} /> : undefined}
            >
              <Field label="Store name" name="name" value={v.name} error={e.name} maxLength={80} />
              <Field label="Web address" value={webAddress} mono readOnly hint="This can’t change once the store is open." />
              <Field label="Tagline" name="tagline" value={v.tagline} error={e.tagline} maxLength={140} hint="Optional. A short line under your store name." />
              <SelectField label="What you sell" name="kind" value={v.kind} options={kinds} error={e.kind} hint="We use this to suggest pages and sections." />
              <AreaField label="About your store" name="about" value={v.about} error={e.about} />
            </Panel>
            <Panel title="How shoppers reach you" lead="All optional except the email.">
              <Field label="Contact email" name="contactEmail" type="email" value={v.contactEmail} error={e.contactEmail} hint="Shoppers reply to this address." />
              <Field
                label="WhatsApp number"
                name="whatsapp"
                type="tel"
                value={v.whatsapp}
                error={e.whatsapp}
                maxLength={20}
                hint="Optional. Shown in your store footer, with a button that opens WhatsApp."
              />
            </Panel>
            <Panel title="Your social pages">
              <Field label="Instagram" name="instagram" value={v.instagram} error={e.instagram} maxLength={31} hint="Optional. Your Instagram name, shown as a link in your store footer." />
              <Field label="Facebook page" name="facebook" value={v.facebook} error={e.facebook} mono maxLength={500} hint="Optional. Shown as a link in your store footer." />
            </Panel>
          </>
        );
      }}
    </SettingsForm>
  );
}
