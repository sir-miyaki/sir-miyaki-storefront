"use server";
// The back-in-stock form on a sold-out Grocery product (GR-product-soldout →
// GR-product-notify). The store and the product are always looked up again
// from the address; nothing else the browser sends picks them.
import { headers } from "next/headers";
import { clientIp } from "@/lib/rate-limit";
import { slugProblem } from "@/lib/routes";
import { RESTOCK_ERRORS, requestRestock, restockIpAllowed } from "@/lib/shop/restock";

export type RestockFormState = { done: false; error: string | null } | { done: true; email: string };

const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.slice(0, 400) : "");

export async function restockAction(slug: string, product: string, _prev: RestockFormState, form: FormData): Promise<RestockFormState> {
  const store = String(slug);
  if (slugProblem(store) !== null) return { done: false, error: RESTOCK_ERRORS.closed };
  const ip = clientIp(await headers());
  if (!restockIpAllowed(ip)) return { done: false, error: RESTOCK_ERRORS.tooMany };
  const res = await requestRestock(store, String(product), { email: text(form.get("email")), company: text(form.get("company")) }, ip);
  return res.ok ? { done: true, email: res.email } : { done: false, error: res.error };
}
