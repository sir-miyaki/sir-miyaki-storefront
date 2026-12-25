"use client";

// Step 4 of the owner sign-up (design FA-store): the store's name, its web
// address and what it sells. The address follows the name until the owner
// changes it themselves.
import { useState } from "react";
import { useServerForm, FormPending } from "@/components/platform/serverForm";
import { useRemountKey } from "@/components/platform/useRemountKey";
import type { FormState } from "@/lib/dashboard/forms";
import { slugify } from "@/lib/routes";
import { Ms, signupStyles as su } from "./Ms";

export interface KindOption {
  value: string;
  label: string;
}

export function StoreForm({
  action,
  host,
  kinds,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  host: string;
  kinds: KindOption[];
}) {
  const { state, pending, formProps } = useServerForm<FormState>(action, {});
  // New key per answer, so the fields show what was sent after the form's
  // reset (see useRemountKey).
  const formKey = useRemountKey(state);
  const values = state.values ?? {};
  const errors = state.errors ?? {};
  const [name, setName] = useState(values.name ?? "");
  const [address, setAddress] = useState(values.address ?? "");
  const [ownAddress, setOwnAddress] = useState(!!values.address);
  // Kept by the form itself: an answer resets the form to its defaults, and a
  // picked kind mustn't snap back after, say, a taken address.
  const [kind, setKind] = useState(values.kind ?? kinds[0]?.value ?? "");
  const shown = ownAddress ? address : name ? `${host}/${slugify(name)}` : "";

  return (
    <FormPending pending={pending}>
      <form key={formKey} {...formProps} noValidate style={{ display: "contents" }}>
        <section className={su.card}>
          {state.message && Object.keys(errors).length === 0 ? (
            <p className={`${su.fieldError} ${su.formError}`} role="alert">
              <Ms name="error" size={16} />
              {state.message}
            </p>
          ) : null}
          <div className={su.field}>
            <label htmlFor="store-name">Store name</label>
            <input
              id="store-name"
              name="name"
              type="text"
              maxLength={80}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? "store-name-error" : undefined}
              className={`${su.input} ${errors.name ? su.invalid : ""}`}
            />
            {errors.name ? <FieldError id="store-name-error" text={errors.name} /> : null}
          </div>
          <div className={su.field}>
            <label htmlFor="store-address">Web address</label>
            <input
              id="store-address"
              name="address"
              type="text"
              inputMode="url"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={host.length + 41}
              required
              value={shown}
              onChange={(e) => {
                setOwnAddress(true);
                setAddress(e.target.value);
              }}
              aria-invalid={errors.address ? true : undefined}
              aria-describedby={errors.address ? "store-address-error" : undefined}
              className={`${su.input} ${su.address} ${errors.address ? su.invalid : ""}`}
            />
            {errors.address ? <FieldError id="store-address-error" text={errors.address} /> : null}
          </div>
          <div className={su.field}>
            <label htmlFor="store-kind">What do you sell?</label>
            <span className={su.selectWrap}>
              <select
                id="store-kind"
                name="kind"
                required
                value={kind}
                onChange={(e) => setKind(e.target.value)}
                aria-describedby="store-kind-hint"
                className={`${su.input} ${su.select}`}
              >
                {kinds.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </select>
              <Ms name="expand_more" className={su.selectIcon} />
            </span>
            <span id="store-kind-hint" className={su.hint}>
              We use this to suggest your first pages.
            </span>
          </div>
        </section>
        <div className={su.actions}>
          <button type="submit" className={`${su.btn} ${su.primary}`} disabled={pending}>
            Create my store
          </button>
        </div>
      </form>
    </FormPending>
  );
}

function FieldError({ id, text }: { id: string; text: string }) {
  return (
    <span id={id} role="alert" className={su.fieldError}>
      <Ms name="error" size={16} />
      {text}
    </span>
  );
}
