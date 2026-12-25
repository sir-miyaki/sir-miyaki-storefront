"use client";

// Step 2 of the owner sign-up (design FA-details): name, email, password and
// the terms box. Posts to Better Auth (/api/kauth/sign-up/email) with
// acceptTerms, which signs the new owner in and keeps the time the box was
// ticked (lib/kgosi-auth.ts); then on to the card step.
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ERRORS, MAX_EMAIL, MAX_NAME, MAX_PASSWORD, MIN_PASSWORD, friendlyError, looksLikeEmail } from "@/components/auth/errors";
import { goTo } from "@/components/auth/navigate";
import { SIGN_UP_URL } from "@/components/auth/SignUpForm";
import { Ms, signupStyles as su } from "./Ms";

export const TERMS_NEEDED = "Tick the box to agree to the Kgosi terms and privacy policy.";

/** The terms box, shared with the signed-in version of this step. */
export function TermsBox({ invalid }: { invalid?: boolean }) {
  return (
    <label className={su.tick}>
      <input type="checkbox" name="acceptTerms" value="yes" required className={su.hidden} aria-invalid={invalid || undefined} />
      <Ms name="check_box_outline_blank" color="#1F4D3A" className={su.iconOff} />
      <Ms name="check_box" color="#1F4D3A" fill className={su.iconOn} />
      <span>
        {/* Open in a new tab, so reading them keeps what was typed here. */}
        I agree to the{" "}
        <Link href="/terms" target="_blank" rel="noopener">
          Kgosi terms
        </Link>{" "}
        and{" "}
        <Link href="/privacy" target="_blank" rel="noopener">
          privacy policy
        </Link>
        <span className={su.tickNote}>Read them before you tick this box.</span>
      </span>
    </label>
  );
}

export function FormError({ id, text }: { id: string; text: string }) {
  return (
    <p id={id} className={`${su.fieldError} ${su.formError}`} role="alert">
      <Ms name="error" size={16} />
      {text}
    </p>
  );
}

export function DetailsForm({ next }: { next: string }) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The button stays off until this script runs, so a password is never sent
  // as a plain form post.
  useEffect(() => setReady(true), []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    const email = String(data.get("email") ?? "").trim().toLowerCase();
    const password = String(data.get("password") ?? "");
    if (name.length < 1 || name.length > MAX_NAME) return setError(ERRORS.name);
    if (!looksLikeEmail(email)) return setError(ERRORS.badEmail);
    if (password.length < MIN_PASSWORD) return setError(ERRORS.shortPassword);
    if (password.length > MAX_PASSWORD) return setError(ERRORS.longPassword);
    if (data.get("acceptTerms") !== "yes") return setError(TERMS_NEEDED);

    setBusy(true);
    setError(null);
    try {
      const res = await fetch(SIGN_UP_URL, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, email, password, acceptTerms: true }),
      });
      if (res.ok) {
        goTo(next);
        return;
      }
      setError(await friendlyError(res, "signup"));
    } catch {
      setError(ERRORS.offline);
    }
    setBusy(false);
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate aria-describedby={error ? "details-error" : undefined} style={{ display: "contents" }}>
      <section className={su.card}>
        {error ? <FormError id="details-error" text={error} /> : null}
        <div className={su.field}>
          <label htmlFor="details-name">Your name</label>
          <input id="details-name" name="name" type="text" autoComplete="name" maxLength={MAX_NAME} required className={su.input} />
        </div>
        <div className={su.field}>
          <label htmlFor="details-email">Email</label>
          <input
            id="details-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={MAX_EMAIL}
            required
            className={su.input}
          />
        </div>
        <div className={su.field}>
          <label htmlFor="details-password">Password</label>
          <input
            id="details-password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={MIN_PASSWORD}
            maxLength={MAX_PASSWORD}
            required
            aria-describedby="details-password-rule"
            className={su.input}
          />
          <span id="details-password-rule" className={su.hint}>
            At least {MIN_PASSWORD} characters.
          </span>
        </div>
        <TermsBox invalid={error === TERMS_NEEDED} />
      </section>
      <div className={su.actions}>
        <button type="submit" className={`${su.btn} ${su.primary}`} disabled={!ready || busy}>
          {busy ? "Creating your account..." : "Continue to card"}
        </button>
      </div>
    </form>
  );
}
