"use server";
// The signed-in shopper's account forms (step 7): GR-details, GR-password,
// GR-emails, GR-delete, GR-address-new and a saved address's Make default and
// Remove. Each one finds the shopper again from this store's session cookie
// (requireShopper, which sends a signed-out browser to GR-signin); the slug is
// bound by the page, and nothing else the browser sends decides whose account
// or which store a change is for. Next's server actions check the Origin
// header, so another site can't post these forms (CSRF).
import { headers } from "next/headers";
import { signOutAction } from "./actions";
import { goTo } from "@/lib/dashboard/go-to";
import { requireShopper } from "@/lib/shop/shopper-auth";
import { addAddress, changePassword, deleteAccount, makeDefaultAddress, removeAddress, saveDetails, saveEmailChoices } from "@/lib/shop/shopper-account";
import { addressNewPath, addressSavedPath, addressesPath, deletePath, detailsPath, detailsSavedPath, emailsPath, passwordPath, resetDonePath } from "@/lib/shop/shopper-paths";
import type { AddressErrors, DeleteErrors, DetailsErrors, PasswordErrors } from "@/lib/shop/shopper-words";

export type DetailsState = { errors: DetailsErrors };
export type PasswordState = { errors: PasswordErrors };
export type EmailsState = { error: string | null };
export type DeleteState = { errors: DeleteErrors; deletedEmail: string | null };
export type AddressState = { errors: AddressErrors };

const field = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v : "";
};

/** GR-details' "Save details": then GR-details-saved (the page again, with its line). */
export async function detailsAction(slug: string, _prev: DetailsState, form: FormData): Promise<DetailsState | { target: string }> {
  const s = String(slug);
  const shopper = await requireShopper(s, detailsPath(s));
  const res = await saveDetails(shopper, { firstName: field(form, "firstName"), lastName: field(form, "lastName"), email: field(form, "email"), phone: field(form, "phone"), current: field(form, "current") }, await headers());
  if (!res.ok) return { errors: res.errors };
  return goTo(detailsSavedPath(s));
}

export async function passwordAction(slug: string, _prev: PasswordState, form: FormData): Promise<PasswordState | { target: string }> {
  const s = String(slug);
  const shopper = await requireShopper(s, passwordPath(s));
  const res = await changePassword(shopper, { current: field(form, "current"), next: field(form, "next"), again: field(form, "again") }, await headers());
  if (!res.ok) return { errors: res.errors };
  return goTo(resetDonePath(s));
}

/** GR-emails' "Save choices": then GR-details-saved, as drawn. */
export async function emailsAction(slug: string, _prev: EmailsState, form: FormData): Promise<EmailsState | { target: string }> {
  const s = String(slug);
  const shopper = await requireShopper(s, emailsPath(s));
  const res = await saveEmailChoices(shopper, { backInStock: field(form, "backInStock"), news: field(form, "news") });
  if (!res.ok) return { error: res.errors.form ?? null };
  return goTo(detailsSavedPath(s));
}

export async function deleteAction(slug: string, _prev: DeleteState, form: FormData): Promise<DeleteState> {
  const s = String(slug);
  const shopper = await requireShopper(s, deletePath(s));
  const res = await deleteAccount(shopper, { password: field(form, "password"), confirm: field(form, "confirm") }, await headers());
  // GR-deleted is drawn in place, so the email never goes in the address bar.
  return res.ok ? { errors: {}, deletedEmail: res.email } : { errors: res.errors, deletedEmail: null };
}

export async function addAddressAction(slug: string, _prev: AddressState, form: FormData): Promise<AddressState | { target: string }> {
  const s = String(slug);
  const shopper = await requireShopper(s, addressNewPath(s));
  const input: Record<string, string> = {};
  for (const k of ["label", "recipient", "phone", "street", "complex", "suburb", "city", "province", "postalCode", "isDefault"]) input[k] = field(form, k);
  const res = await addAddress(shopper, input);
  if (!res.ok) return { errors: res.errors };
  return goTo(addressSavedPath(s, res.id));
}

/** A saved address's "Make default" and "Remove" (forms with the address id). */
export async function addressChangeAction(slug: string, _prev: object, form: FormData): Promise<{ target: string }> {
  const s = String(slug);
  const shopper = await requireShopper(s, addressesPath(s));
  const id = field(form, "id");
  if (field(form, "do") === "remove") await removeAddress(shopper, id);
  else await makeDefaultAddress(shopper, id);
  return goTo(addressesPath(s));
}

/** The account menu's "Sign out" (then GR-signedout), as a form action. */
export async function signOutFormAction(slug: string, _prev: object, _form: FormData): Promise<{ target: string }> {
  void _prev;
  void _form;
  return signOutAction(String(slug));
}
