"use server";
// GR-contact's "Send message". The store comes from the address only.
import { headers } from "next/headers";
import { clientIp } from "@/lib/rate-limit";
import { slugProblem } from "@/lib/routes";
import { sendContactMessage } from "@/lib/shop/store-help";
import { HELP_WORDS } from "@/lib/shop/store-help-words";
import type { HelpFormState } from "@/lib/shop/help-form-state";

export async function contactAction(slug: string, _prev: HelpFormState, form: FormData): Promise<HelpFormState> {
  const store = String(slug);
  if (slugProblem(store) !== null) return { errors: { form: HELP_WORDS.errClosed } };
  const ip = clientIp(await headers());
  const res = await sendContactMessage(store, { name: form.get("name"), email: form.get("email"), message: form.get("message"), company: form.get("company") }, ip);
  return res.ok ? { errors: {}, sent: true } : { errors: res.errors };
}
