"use client";
import { useState } from "react";
import { FormPending, useServerForm } from "@/components/platform/serverForm";
import { ui } from "@/components/platform/AppShell";
import { useRemountKey } from "@/components/platform/useRemountKey";
import type { FormState } from "@/lib/dashboard/forms";
import { slugify } from "@/lib/routes";
import { describedBy, FieldError, FormMessage, pick, SubmitButton } from "./FormBits";

export interface PlanChoice {
  id: string;
  name: string;
  price: string;
  blurb: string;
}

export function CreateStoreForm({
  action,
  plans,
  kinds,
  defaultPlan,
  host,
  trialDays,
  refundDays,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  plans: PlanChoice[];
  kinds: readonly string[];
  defaultPlan: string;
  host: string;
  trialDays: number;
  refundDays: number;
}) {
  const { state, pending, formProps } = useServerForm(action, {} as FormState);
  const [slug, setSlug] = useState(() => pick(state, "slug", ""));
  const [slugTouched, setSlugTouched] = useState(false);
  const formKey = useRemountKey(state);
  // The plan picked since the action last answered. Once it answers, the plan
  // it hands back wins, so the select, the price and the trial text all show
  // the plan the next submit would send.
  const [picked, setPicked] = useState<{ state: FormState; plan: string } | null>(null);
  const plan = picked && picked.state === state ? picked.plan : pick(state, "plan", defaultPlan);
  const chosen = plans.find((p) => p.id === plan) ?? plans[0];

  return (
    <FormPending pending={pending}>
    <form key={formKey} {...formProps} className={ui.form} noValidate>
      <FormMessage state={state} />

      <div className={ui.field}>
        <label className={ui.label} htmlFor="name">
          Store name
        </label>
        <input
          id="name"
          name="name"
          className={ui.input}
          required
          maxLength={80}
          defaultValue={pick(state, "name", "")}
          aria-invalid={Boolean(state.errors?.name)}
          aria-describedby={describedBy(state, "name")}
          onChange={(e) => {
            if (!slugTouched) setSlug(slugify(e.target.value));
          }}
        />
        <FieldError state={state} name="name" />
      </div>

      <div className={ui.field}>
        <label className={ui.label} htmlFor="slug">
          Store address
        </label>
        <input
          id="slug"
          name="slug"
          className={`${ui.input} ${ui.mono}`}
          required
          maxLength={40}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={slug}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value.toLowerCase());
          }}
          aria-invalid={Boolean(state.errors?.slug)}
          aria-describedby={describedBy(state, "slug", true)}
        />
        <p className={ui.hint} id="slug-hint">
          Your store will live at <span className={ui.mono}>{host}/{slug || "your-store"}</span>. Lower-case letters, numbers and
          hyphens.
        </p>
        <FieldError state={state} name="slug" />
      </div>

      <div className={ui.field}>
        <label className={ui.label} htmlFor="kind">
          What do you sell?
        </label>
        <select id="kind" name="kind" className={ui.select} defaultValue={pick(state, "kind", "Clothing")}>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <FieldError state={state} name="kind" />
      </div>

      <div className={ui.field}>
        <label className={ui.label} htmlFor="plan">
          Plan
        </label>
        <select
          id="plan"
          name="plan"
          className={ui.select}
          defaultValue={chosen?.id}
          onChange={(e) => setPicked({ state, plan: e.target.value })}
        >
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}, {p.price} a month
            </option>
          ))}
        </select>
        {chosen ? <p className={ui.hint}>{chosen.blurb}</p> : null}
        <FieldError state={state} name="plan" />
      </div>

      {chosen ? (
        <div className={ui.cardTight}>
          <h2 className={ui.h3}>How the free trial works</h2>
          <ul className={ui.stack}>
            <li>{trialDays} days free. Kgosi never takes a cut of your sales.</li>
            <li>Next, you add a card through PayFast. Nothing is charged today.</li>
            <li>
              From day {trialDays + 1} your card is charged {chosen.price} a month for the {chosen.name} plan, unless you cancel
              before then.
            </li>
            <li>Cancel any time from your dashboard.</li>
            <li>Charged and changed your mind? Ask for a refund within {refundDays} days.</li>
          </ul>
        </div>
      ) : null}

      <SubmitButton>Create store</SubmitButton>
    </form>
    </FormPending>
  );
}
