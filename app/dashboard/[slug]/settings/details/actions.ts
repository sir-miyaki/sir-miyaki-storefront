"use server";
// Server actions for Settings > Store details and Settings > Delivery. Each
// checks that the signed-in person owns the store (looked up from the slug,
// never from the browser) before the logic in lib/dashboard/details runs.
import { revalidatePath } from "next/cache";
import { requireStoreAccess } from "@/lib/platform";
import { formToRaw, type FormState } from "@/lib/dashboard/forms";
import { saveDelivery, saveDetails } from "@/lib/dashboard/details";

function cleanSlug(slug: unknown): string {
  return typeof slug === "string" && /^[a-z0-9-]{1,40}$/.test(slug) ? slug : "-";
}

async function run(slugArg: string, form: FormData, save: typeof saveDetails): Promise<FormState> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  const res = await save(store, formToRaw(form));
  if (!res.ok) return res;
  revalidatePath(`/dashboard/${slug}`, "layout");
  revalidatePath(`/${slug}`, "layout");
  return { ok: true };
}

export async function saveDetailsAction(slugArg: string, _prev: FormState, form: FormData): Promise<FormState> {
  return run(slugArg, form, saveDetails);
}

export async function saveDeliveryAction(slugArg: string, _prev: FormState, form: FormData): Promise<FormState> {
  return run(slugArg, form, saveDelivery);
}
