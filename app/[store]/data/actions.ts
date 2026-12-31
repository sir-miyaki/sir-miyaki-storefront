"use server";
// GR-data's "Send request". The store comes from the address only; on
// success the shopper sees GR-data-sent.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { clientIp } from "@/lib/rate-limit";
import { slugProblem } from "@/lib/routes";
import { sendPopiaRequest } from "@/lib/shop/store-help";
import { HELP_WORDS, helpPaths } from "@/lib/shop/store-help-words";
import type { HelpFormState } from "@/lib/shop/help-form-state";

export async function dataAction(slug: string, _prev: HelpFormState, form: FormData): Promise<HelpFormState> {
  const store = String(slug);
  if (slugProblem(store) !== null) return { errors: { form: HELP_WORDS.errClosed } };
  const ip = clientIp(await headers());
  const res = await sendPopiaRequest(store, { email: form.get("email"), kind: form.get("kind"), note: form.get("note"), company: form.get("company") }, ip);
  if (!res.ok) return { errors: res.errors };
  redirect(res.id ? helpPaths(store).dataSent(res.id) : `/${store}`);
}
