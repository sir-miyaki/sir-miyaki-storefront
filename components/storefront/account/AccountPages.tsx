"use client";
// The forms of a shopper's signed-in account pages (step 7, canvas 2):
// GR-details, GR-password, GR-emails, GR-delete, GR-address-new, a saved
// address's Make default and Remove, and the menu's Sign out. Words and
// values as drawn at 1440 and 390. Error lines aren't drawn on a GR screen;
// they use the checkout's and the owner's approved lines (shopper-words.ts)
// in A's wrong-field look.
import Link from "next/link";
import { useState } from "react";
import { useServerForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import { ADDRESS_MAX, CHANGE_MIN_PASSWORD, MAX_EMAIL, MAX_NAME, MAX_PASSWORD, MAX_PHONE, PROVINCES } from "@/lib/shop/shopper-words";
import type { AddressState, DeleteState, DetailsState, EmailsState, PasswordState } from "@/app/[store]/account/account-actions";
import { signOutFormAction } from "@/app/[store]/account/account-actions";
import styles from "./Account.module.css";

type Act<S> = (prev: S, form: FormData) => Promise<S | { target: string }>;

function ErrorLine({ id, text }: { id: string; text?: string | null }) {
  if (!text) return null;
  return (
    <span id={id} role="alert" className={styles.err}>
      <SMIcon name="error" style={{ fontSize: 16 }} />
      {text}
    </span>
  );
}

interface FieldProps {
  id: string;
  name: string;
  label: string;
  type?: "text" | "email" | "password" | "tel";
  autoComplete: string;
  max: number;
  defaultValue?: string;
  placeholder?: string;
  hint?: string;
  required?: boolean;
  inputMode?: "numeric";
  error?: string;
}

function Field({ id, name, label, type = "text", autoComplete, max, defaultValue, placeholder, hint, required = true, inputMode, error }: FieldProps) {
  return (
    <div className={styles.fld}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        maxLength={max}
        defaultValue={defaultValue}
        placeholder={placeholder}
        required={required}
        inputMode={inputMode}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={error ? `${styles.inp} ${styles.wrong}` : styles.inp}
      />
      {hint ? <span className={styles.hint}>{hint}</span> : null}
      <ErrorLine id={`${id}-error`} text={error} />
    </div>
  );
}

/** The account menu's "Sign out": ends this store's session, then GR-signedout. */
export function SignOutButton({ slug }: { slug: string }) {
  const { pending, formProps } = useServerForm(signOutFormAction.bind(null, slug), {});
  return (
    <form {...formProps} className={styles.menuForm}>
      <button type="submit" className={styles.miOut} disabled={pending}>
        Sign out
      </button>
    </form>
  );
}

/** GR-details' form (GR-details-saved shows the same form under its line). */
export function DetailsForm({ action, values }: { action: Act<DetailsState>; values: { firstName: string; lastName: string; email: string; phone: string } }) {
  const { state, pending, formProps } = useServerForm(action, { errors: {} });
  const e = state.errors;
  const [email, setEmail] = useState(values.email);
  const emailChanged = email.trim().toLowerCase() !== values.email.trim().toLowerCase();
  return (
    <form {...formProps} className={styles.stack} noValidate>
      <ErrorLine id="details-form-error" text={e.form} />
      <div className={styles.row2}>
        <Field id="details-first" name="firstName" label="First name" autoComplete="given-name" max={MAX_NAME} defaultValue={values.firstName} error={e.firstName} />
        <Field id="details-last" name="lastName" label="Last name" autoComplete="family-name" max={MAX_NAME} defaultValue={values.lastName} error={e.lastName} />
      </div>
      <div className={styles.fld}>
        <label htmlFor="details-email" className={styles.label}>
          Email
        </label>
        <input
          id="details-email"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={MAX_EMAIL}
          defaultValue={values.email}
          required
          onChange={(ev) => setEmail(ev.currentTarget.value)}
          aria-invalid={e.email ? true : undefined}
          aria-describedby={e.email ? "details-email-error" : undefined}
          className={e.email ? `${styles.inp} ${styles.wrong}` : styles.inp}
        />
        <span className={styles.hint}>We send order updates and receipts here.</span>
        <ErrorLine id="details-email-error" text={e.email} />
      </div>
      {/* Approved in principle 29 Dec: only while the email differs from the saved one. */}
      {emailChanged || e.current ? (
        <Field id="details-current" name="current" label="Current password" type="password" autoComplete="current-password" max={MAX_PASSWORD} error={e.current} />
      ) : null}
      <Field id="details-phone" name="phone" label="Phone (optional)" type="tel" autoComplete="tel" max={MAX_PHONE} defaultValue={values.phone} required={false} hint="Only for delivery drivers." error={e.phone} />
      <div className={styles.btns}>
        <button type="submit" className={`${styles.b} ${styles.solid}`} disabled={pending}>
          Save details
        </button>
      </div>
    </form>
  );
}

/** GR-password's form. */
export function PasswordForm({ action, cancelHref, forgotHref }: { action: Act<PasswordState>; cancelHref: string; forgotHref: string }) {
  const { state, pending, formProps } = useServerForm(action, { errors: {} });
  const e = state.errors;
  return (
    <form {...formProps} className={styles.stack} noValidate>
      <ErrorLine id="password-form-error" text={e.form} />
      <Field id="password-current" name="current" label="Current password" type="password" autoComplete="current-password" max={MAX_PASSWORD} error={e.current} />
      <Field id="password-next" name="next" label="New password" type="password" autoComplete="new-password" max={MAX_PASSWORD} hint={`At least ${CHANGE_MIN_PASSWORD} characters. A short sentence works well.`} error={e.next} />
      <Field id="password-again" name="again" label="New password again" type="password" autoComplete="new-password" max={MAX_PASSWORD} error={e.again} />
      <div className={styles.btns}>
        <button type="submit" className={`${styles.b} ${styles.solid}`} disabled={pending}>
          Change password
        </button>
        <Link href={cancelHref} prefetch={false} className={`${styles.b} ${styles.ghost}`}>
          Cancel
        </Link>
      </div>
      <Link href={forgotHref} prefetch={false} className={styles.forgotLink}>
        Forgot your current password?
      </Link>
    </form>
  );
}

function Pref({ title, sub, name, on, always }: { title: string; sub: string; name?: string; on: boolean; always?: boolean }) {
  const [checked, setChecked] = useState(on);
  const word = always ? "On, always" : checked ? "On" : "Off";
  const id = `pref-${name ?? title.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className={styles.pref}>
      <div className={styles.rowText}>
        <label htmlFor={id} className={styles.nm}>
          {title}
        </label>
        <span className={styles.sub}>{sub}</span>
      </div>
      <span className={styles.sw}>
        <span className={styles.swLabel} aria-hidden="true">
          {word}
        </span>
        <input
          id={id}
          type="checkbox"
          role="switch"
          name={name}
          className={styles.track}
          checked={checked}
          disabled={always}
          aria-label={`${title}: ${word}`}
          onChange={(ev) => setChecked(ev.currentTarget.checked)}
        />
      </span>
    </div>
  );
}

/** GR-emails' switches and Save choices. */
export function EmailsForm({ action, backInStock, news }: { action: Act<EmailsState>; backInStock: boolean; news: boolean }) {
  const { state, pending, formProps } = useServerForm(action, { error: null });
  return (
    <form {...formProps} className={styles.w640}>
      <ErrorLine id="emails-form-error" text={state.error} />
      <Pref title="Orders and receipts" sub="Order confirmed, sent, delivered and your receipts. Needed for every order." on always />
      <Pref title="Returns" sub="Updates when you report a problem with an order." on always />
      <Pref title="Back in stock" sub="When something on your wishlist is back." name="backInStock" on={backInStock} />
      <Pref title="News and offers" sub="New products, specials and recipes, about twice a month." name="news" on={news} />
      <div className={styles.btns}>
        <button type="submit" className={`${styles.b} ${styles.solid}`} disabled={pending}>
          Save choices
        </button>
      </div>
    </form>
  );
}

/** GR-delete's password, box and buttons. */
export function DeleteForm({ state, pending, formProps, keepHref }: { state: DeleteState; pending: boolean; formProps: object; keepHref: string }) {
  const e = state.errors;
  return (
    <form {...formProps} className={`${styles.stack} ${styles.mt24}`} noValidate>
      <ErrorLine id="delete-form-error" text={e.form} />
      <Field id="delete-password" name="password" label="Type your password to confirm" type="password" autoComplete="current-password" max={MAX_PASSWORD} error={e.password} />
      <div className={styles.fld}>
        <label className={styles.check}>
          <input type="checkbox" name="confirm" className={styles.box} aria-invalid={e.confirm ? true : undefined} aria-describedby={e.confirm ? "delete-confirm-error" : undefined} />
          <span>I understand this can’t be undone.</span>
        </label>
        <ErrorLine id="delete-confirm-error" text={e.confirm} />
      </div>
      <div className={styles.btns}>
        <button type="submit" className={`${styles.b} ${styles.out} ${styles.danger}`} disabled={pending}>
          Delete my account
        </button>
        <Link href={keepHref} prefetch={false} className={`${styles.b} ${styles.ghost}`}>
          Keep my account
        </Link>
      </div>
    </form>
  );
}

function Province({ error }: { error?: string }) {
  return (
    <div className={styles.fld}>
      <label htmlFor="address-province" className={styles.label}>
        Province
      </label>
      <span className={styles.selWrap}>
        <select id="address-province" name="province" defaultValue="Gauteng" required aria-invalid={error ? true : undefined} aria-describedby={error ? "address-province-error" : undefined} className={error ? `${styles.select} ${styles.wrong}` : styles.select}>
          {PROVINCES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <span className={styles.selIcon}>
          <SMIcon name="expand_more" />
        </span>
      </span>
      <ErrorLine id="address-province-error" text={error} />
    </div>
  );
}

/** GR-address-new's form. */
export function AddressForm({ action, cancelHref }: { action: Act<AddressState>; cancelHref: string }) {
  const { state, pending, formProps } = useServerForm(action, { errors: {} });
  const e = state.errors;
  return (
    <form {...formProps} className={styles.stack} noValidate>
      <ErrorLine id="address-form-error" text={e.form} />
      <Field id="address-label" name="label" label="Name for this address" autoComplete="off" max={ADDRESS_MAX.label} hint="For example Home or Work, so you can tell them apart." error={e.label} />
      <div className={styles.row2}>
        <Field id="address-recipient" name="recipient" label="Who receives it" autoComplete="name" max={ADDRESS_MAX.recipient} error={e.recipient} />
        <Field id="address-phone" name="phone" label="Phone for the driver" type="tel" autoComplete="tel" max={ADDRESS_MAX.phone} error={e.phone} />
      </div>
      <Field id="address-street" name="street" label="Street address" autoComplete="address-line1" max={ADDRESS_MAX.street} error={e.street} />
      <Field id="address-complex" name="complex" label="Complex or building (optional)" autoComplete="address-line2" max={ADDRESS_MAX.complex} placeholder="Unit, complex or floor" required={false} error={e.complex} />
      <div className={styles.row2}>
        <Field id="address-suburb" name="suburb" label="Suburb" autoComplete="address-level3" max={ADDRESS_MAX.suburb} error={e.suburb} />
        <Field id="address-city" name="city" label="City or town" autoComplete="address-level2" max={ADDRESS_MAX.city} error={e.city} />
      </div>
      <div className={styles.row2}>
        <Province error={e.province} />
        <Field id="address-postal" name="postalCode" label="Postal code" autoComplete="postal-code" inputMode="numeric" max={ADDRESS_MAX.postalCode} error={e.postalCode} />
      </div>
      <label className={styles.check}>
        <input type="checkbox" name="isDefault" className={styles.box} />
        <span>Make this my default address</span>
      </label>
      <div className={styles.btns}>
        <button type="submit" className={`${styles.b} ${styles.solid}`} disabled={pending}>
          Save address
        </button>
        <Link href={cancelHref} prefetch={false} className={`${styles.b} ${styles.ghost}`}>
          Cancel
        </Link>
      </div>
    </form>
  );
}

/** A saved address's "Make default" or "Remove". */
export function AddressChange({ action, id, kind }: { action: (prev: object, form: FormData) => Promise<{ target: string }>; id: string; kind: "default" | "remove" }) {
  const { pending, formProps } = useServerForm(action, {});
  return (
    <form {...formProps} className={styles.menuForm}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="do" value={kind} />
      <button type="submit" className={`${styles.linkBtn} ${kind === "remove" ? styles.cardLinkMuted : styles.cardLink}`} disabled={pending}>
        {kind === "remove" ? "Remove" : "Make default"}
      </button>
    </form>
  );
}
