"use server";
// The store's mailing list forms: "The list" band on the home page and the
// unsubscribe page. The store is always looked up again from the slug; nothing
// the browser sends decides which store's list is changed.
import { headers } from "next/headers";
import { clientIp } from "@/lib/rate-limit";
import { slugProblem } from "@/lib/routes";
import type { ListFormState } from "@/components/storefront/StoreNewsletter";
import { JOIN_ERRORS, joinIpAllowed, joinList, leaveAllowed, leaveList, TOO_MANY } from "@/lib/shop/subscribers";

const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

/** Joins the store's list from the home page band. */
export async function joinListAction(slug: string, _prev: ListFormState, form: FormData): Promise<ListFormState> {
  const store = String(slug);
  // Only a well-formed store address gets as far as the rate-limit windows.
  if (slugProblem(store) !== null) return { done: false, error: JOIN_ERRORS.closed };
  const ip = clientIp(await headers());
  // The address limit comes before the store is looked up; the store's own
  // limits are counted inside joinList, once the store is known to be open.
  if (!joinIpAllowed(ip)) return { done: false, error: TOO_MANY };
  const res = await joinList(store, { email: text(form.get("email")), company: text(form.get("company")) }, ip);
  return res.ok ? { done: true } : { done: false, error: res.error };
}

/** Leaves the store's list from the signed unsubscribe link. */
export async function leaveListAction(slug: string, _prev: ListFormState, form: FormData): Promise<ListFormState> {
  if (!leaveAllowed(clientIp(await headers()))) return { done: false, error: TOO_MANY };
  const res = await leaveList(String(slug), text(form.get("t")));
  return res.ok ? { done: true } : { done: false, error: res.error };
}
