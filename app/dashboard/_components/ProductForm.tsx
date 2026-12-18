"use client";
import { FormPending, useServerForm } from "@/components/platform/serverForm";
import { ui } from "@/components/platform/AppShell";
import type { FormState } from "@/lib/dashboard/forms";
import { describedBy, FieldError, FormMessage, pick, SubmitButton } from "./FormBits";

export interface ProductFormValues {
  name: string;
  description: string;
  category: string;
  price: string;
  compareAt: string;
  imageUrl: string;
  hoverImageUrl: string;
  /** More photo addresses, one per line. */
  galleryUrls: string;
  tag: string;
  /** Sizes with their stock, one per line, like "M: 4". */
  sizes: string;
  stock: string;
  active: boolean;
}

/** Empty values for a new product. */
export const EMPTY_PRODUCT: ProductFormValues = {
  name: "",
  description: "",
  category: "",
  price: "",
  compareAt: "",
  imageUrl: "",
  hoverImageUrl: "",
  galleryUrls: "",
  tag: "",
  sizes: "",
  stock: "0",
  active: true,
};

export function ProductForm({
  action,
  initial,
  submitLabel,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  initial: ProductFormValues;
  submitLabel: string;
}) {
  const { state, pending, formProps } = useServerForm(action, {} as FormState);
  const activeDefault = state.values ? state.values.active === "on" : initial.active;

  const text = (name: keyof ProductFormValues, label: string, opts: { max: number; hint?: string; mode?: "decimal" | "numeric"; type?: string; required?: boolean }) => (
    <div className={ui.field}>
      <label className={ui.label} htmlFor={name}>
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={opts.type ?? "text"}
        inputMode={opts.mode}
        className={ui.input}
        maxLength={opts.max}
        required={opts.required}
        defaultValue={pick(state, name, String(initial[name]))}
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

  const area = (name: "galleryUrls" | "sizes", label: string, hint: string, max: number) => (
    <div className={ui.field}>
      <label className={ui.label} htmlFor={name}>
        {label}
      </label>
      <textarea
        id={name}
        name={name}
        className={ui.textarea}
        maxLength={max}
        rows={4}
        defaultValue={pick(state, name, initial[name])}
        aria-invalid={Boolean(state.errors?.[name])}
        aria-describedby={describedBy(state, name, true)}
      />
      <p className={ui.hint} id={`${name}-hint`}>
        {hint}
      </p>
      <FieldError state={state} name={name} />
    </div>
  );

  return (
    <FormPending pending={pending}>
    <form {...formProps} className={ui.form} noValidate>
      <FormMessage state={state} />
      {text("name", "Name", { max: 120, required: true })}
      <div className={ui.field}>
        <label className={ui.label} htmlFor="description">
          Description
        </label>
        <textarea
          id="description"
          name="description"
          className={ui.textarea}
          maxLength={4000}
          rows={5}
          defaultValue={pick(state, "description", initial.description)}
          aria-invalid={Boolean(state.errors?.description)}
          aria-describedby={describedBy(state, "description")}
        />
        <FieldError state={state} name="description" />
      </div>
      {text("category", "Category", { max: 60, hint: "Optional, like Dresses or Candles." })}
      <div className={`${ui.grid} ${ui.grid2}`}>
        {text("price", "Price (rand)", { max: 12, mode: "decimal", hint: "Like 250 or 250.50.", required: true })}
        {text("compareAt", "Was-price (rand)", { max: 12, mode: "decimal", hint: "Optional. Shown crossed out; must be higher than the price." })}
      </div>
      {text("imageUrl", "Image address", { max: 500, type: "url", hint: "Optional. A link starting with https://" })}
      {text("hoverImageUrl", "Second image address", { max: 500, type: "url", hint: "Optional. Shown when a shopper points at the product." })}
      {area("galleryUrls", "More photos", "Optional. One https:// link per line, up to 8. Shown on the product page.", 4100)}
      {text("tag", "Label", { max: 20, hint: "Optional, like New or Limited. Shown on the photo." })}
      {area("sizes", "Sizes", 'Optional. One size per line with how many you have, like "M: 4". With sizes, stock is their total.', 600)}
      {text("stock", "Stock", { max: 6, mode: "numeric", hint: "How many you have, 0 to 100,000. Not used when you list sizes." })}
      <label className={ui.check}>
        <input type="checkbox" name="active" defaultChecked={activeDefault} />
        <span>Show this product in the store</span>
      </label>
      <SubmitButton>{submitLabel}</SubmitButton>
    </form>
    </FormPending>
  );
}
