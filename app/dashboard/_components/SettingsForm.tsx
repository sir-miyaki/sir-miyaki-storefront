"use client";
import { ui } from "@/components/platform/AppShell";
import { FormPending, useServerForm } from "@/components/platform/serverForm";
import { useRemountKey } from "@/components/platform/useRemountKey";
import type { FormState } from "@/lib/dashboard/forms";
import type { SettingsView } from "@/lib/dashboard/settings";
import { describedBy, FieldError, FormMessage, pick, SubmitButton } from "./FormBits";

type TextKey = Exclude<keyof SettingsView, "usePlatformSandbox" | "hasPassphrase">;

export function SettingsForm({
  action,
  view,
  kinds,
  fonts,
  sandbox,
  payout,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  /** Safe values only: the passphrase itself is never passed here. */
  view: SettingsView;
  kinds: readonly string[];
  fonts: ReadonlyArray<{ id: string; label: string }>;
  sandbox: boolean;
  payout: string;
}) {
  const { state, pending, formProps } = useServerForm(action, {} as FormState);
  // New key per answer: the selects remount showing what was sent (see useRemountKey).
  const formKey = useRemountKey(state);

  const field = (
    name: TextKey,
    label: string,
    opts: { max: number; hint?: string; type?: string; mode?: "decimal" | "numeric" | "tel" | "email" | "url"; mono?: boolean } = { max: 200 },
  ) => (
    <div className={ui.field}>
      <label className={ui.label} htmlFor={name}>
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={opts.type ?? "text"}
        inputMode={opts.mode}
        className={`${ui.input}${opts.mono ? ` ${ui.mono}` : ""}`}
        maxLength={opts.max}
        defaultValue={pick(state, name, view[name])}
        aria-invalid={Boolean(state.errors?.[name])}
        aria-describedby={describedBy(state, name, Boolean(opts.hint))}
      />
      {opts.hint ? (
        <p className={ui.hint} id={`${name}-hint`}>
          {opts.hint}
        </p>
      ) : null}
      <FieldError state={state} name={name} />
    </div>
  );

  const colour = (name: "colorPrimary" | "colorAccent" | "colorBackground", label: string) => (
    <div className={ui.field}>
      <label className={ui.label} htmlFor={name}>
        {label}
      </label>
      <input
        id={name}
        name={name}
        type="color"
        className={ui.input}
        defaultValue={pick(state, name, view[name])}
        aria-invalid={Boolean(state.errors?.[name])}
        aria-describedby={describedBy(state, name)}
      />
      <FieldError state={state} name={name} />
    </div>
  );

  const sandboxDefault = state.values ? state.values.usePlatformSandbox === "on" : view.usePlatformSandbox;

  return (
    <FormPending pending={pending}>
    <form key={formKey} {...formProps} className={ui.form} noValidate>
      <FormMessage state={state} />

      <fieldset className={ui.stack}>
        <legend className={ui.h2}>Your store</legend>
        {field("name", "Store name", { max: 80 })}
        {field("tagline", "Tagline", { max: 140, hint: "One short line under your name." })}
        <div className={ui.field}>
          <label className={ui.label} htmlFor="about">
            About your store
          </label>
          <textarea
            id="about"
            name="about"
            rows={5}
            maxLength={2000}
            className={ui.textarea}
            defaultValue={pick(state, "about", view.about)}
            aria-invalid={Boolean(state.errors?.about)}
            aria-describedby={describedBy(state, "about")}
          />
          <FieldError state={state} name="about" />
        </div>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="kind">
            What you sell
          </label>
          <select id="kind" name="kind" className={ui.select} defaultValue={pick(state, "kind", view.kind)}>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <FieldError state={state} name="kind" />
        </div>
      </fieldset>

      <fieldset className={ui.stack}>
        <legend className={ui.h2}>Look</legend>
        <div className={`${ui.grid} ${ui.grid3}`}>
          {colour("colorPrimary", "Main colour")}
          {colour("colorAccent", "Accent colour")}
          {colour("colorBackground", "Background colour")}
        </div>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="fontPairing">
            Fonts
          </label>
          <select id="fontPairing" name="fontPairing" className={ui.select} defaultValue={pick(state, "fontPairing", view.fontPairing)}>
            {fonts.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
          <FieldError state={state} name="fontPairing" />
        </div>
        {/* Text, not type="url": a logo chosen on Settings, Look is a path on this site (/api/logos/…), which type="url" refuses. */}
        {field("logoUrl", "Logo address", { max: 500, mode: "url", hint: "Optional. A link to your logo starting with https://" })}
      </fieldset>

      <fieldset className={ui.stack}>
        <legend className={ui.h2}>Contact and delivery</legend>
        {field("contactEmail", "Contact email", { max: 200, type: "email", mode: "email" })}
        {field("whatsapp", "WhatsApp number", { max: 20, type: "tel", mode: "tel", hint: "Like +27 82 123 4567." })}
        {field("instagram", "Instagram handle", { max: 31, hint: "Just the handle, like my.store." })}
        {field("facebook", "Facebook page", { max: 500, type: "url", hint: "Your page's https://www.facebook.com/… address." })}
        {field("delivery", "Delivery fee (rand)", { max: 10, mode: "decimal", hint: "One flat fee per order. 0 for free delivery." })}
      </fieldset>

      <fieldset className={ui.stack}>
        <legend className={ui.h2}>PayFast</legend>
        <p className={ui.notice}>{payout}</p>
        <p className={ui.small}>Shoppers pay into your own PayFast account. Kgosi never takes a cut of your sales.</p>
        {field("payfastMerchantId", "Merchant ID", { max: 20, mode: "numeric", mono: true })}
        {field("payfastMerchantKey", "Merchant key", { max: 40, mono: true })}
        <div className={ui.field}>
          <label className={ui.label} htmlFor="payfastPassphrase">
            Passphrase
          </label>
          <input
            id="payfastPassphrase"
            name="payfastPassphrase"
            type="password"
            autoComplete="new-password"
            className={ui.input}
            maxLength={100}
            defaultValue=""
            aria-invalid={Boolean(state.errors?.payfastPassphrase)}
            aria-describedby={describedBy(state, "payfastPassphrase", true)}
          />
          <p className={ui.hint} id="payfastPassphrase-hint">
            {view.hasPassphrase
              ? "A passphrase is saved. Leave this blank to keep it, or type a new one to replace it."
              : "No passphrase saved. Add the one set in your PayFast account, if any."}
          </p>
          <FieldError state={state} name="payfastPassphrase" />
        </div>
        {view.hasPassphrase ? (
          <label className={ui.check}>
            <input type="checkbox" name="clearPassphrase" defaultChecked={false} />
            <span>Clear the saved passphrase</span>
          </label>
        ) : null}
        {sandbox ? (
          <label className={ui.check}>
            <input type="checkbox" name="usePlatformSandbox" defaultChecked={sandboxDefault} />
            <span>Use Kgosi&apos;s PayFast test account for test orders</span>
          </label>
        ) : null}
      </fieldset>

      <SubmitButton>Save settings</SubmitButton>
    </form>
    </FormPending>
  );
}
