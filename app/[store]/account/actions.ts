"use server";
// The shopper-account forms of a store (step 7): GR-signup, GR-signin,
// GR-forgot, GR-reset and signing out. The store is always looked up again
// from the slug bound by the page; nothing else the browser sends decides
// which store an account belongs to. Next's server actions check the Origin
// header, so another site can't post these forms (CSRF).
import { headers } from "next/headers";
import { goTo } from "@/lib/dashboard/go-to";
import { createShopper, requestShopperReset, resetShopperPassword, signIn, signOut } from "@/lib/shop/shopper-auth";
import { accountPath, forgotPath, resetDonePath, safeNext, signedOutPath } from "@/lib/shop/shopper-paths";
import type { ResetErrors, SigninErrors, SignupErrors } from "@/lib/shop/shopper-words";

export type SignupState = { errors: SignupErrors; sentTo?: string | null };
export type SigninState = { errors: SigninErrors };
export type ForgotState = { sentTo: string | null; error: string | null };
export type ResetState = { errors: ResetErrors };

const field = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v : "";
};

export async function signupAction(slug: string, _prev: SignupState, form: FormData): Promise<SignupState | { target: string }> {
  const res = await createShopper(
    String(slug),
    { firstName: field(form, "firstName"), lastName: field(form, "lastName"), email: field(form, "email"), password: field(form, "password"), news: field(form, "news") },
    await headers(),
  );
  if (!res.ok) return { errors: res.errors };
  // "Check your email to finish", in place, for a new and an existing email alike.
  return { errors: {}, sentTo: res.email };
}

export async function signinAction(slug: string, _prev: SigninState, form: FormData): Promise<SigninState | { target: string }> {
  const s = String(slug);
  const res = await signIn(s, { email: field(form, "email"), password: field(form, "password") }, await headers());
  if (!res.ok) return { errors: res.errors };
  return goTo(safeNext(s, field(form, "next")) ?? accountPath(s));
}

export async function forgotAction(slug: string, _prev: ForgotState, form: FormData): Promise<ForgotState> {
  const res = await requestShopperReset(String(slug), field(form, "email"), await headers());
  return res.ok ? { sentTo: res.email, error: null } : { sentTo: null, error: res.error };
}

export async function resetAction(slug: string, _prev: ResetState, form: FormData): Promise<ResetState | { target: string }> {
  const s = String(slug);
  const res = await resetShopperPassword(s, form.get("token"), field(form, "next"), field(form, "again"), await headers());
  if (res.ok) return goTo(resetDonePath(s));
  // A link that is used up, past its 30 minutes or from another store: no
  // screen is drawn for it, so back to GR-forgot to ask for a new one.
  if ("expired" in res) return goTo(forgotPath(s));
  return { errors: res.errors };
}

/** Signing out, from the account page (GR-account, next helper): then GR-signedout. */
export async function signOutAction(slug: string): Promise<{ target: string }> {
  const s = String(slug);
  await signOut(s);
  return goTo(signedOutPath(s));
}
