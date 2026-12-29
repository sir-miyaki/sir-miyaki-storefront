"use server";
// Server actions for Settings > Store details and Settings > Delivery. Each
// checks that the signed-in person owns the store (looked up from the slug,
// never from the browser) before the logic in lib/dashboard/details runs.
import { revalidatePath } from "next/cache";
import { goTo } from "@/lib/dashboard/go-to";
import { requireStoreAccess } from "@/lib/platform";
import { formToRaw, type FormState } from "@/lib/dashboard/forms";
import { saveDelivery, saveDetails } from "@/lib/dashboard/details";

function cleanSlug(slug: unknown): string {
  return typeof slug === "string" && /^[a-z0-9-]{1,40}$/.test(slug) ? slug : "-";
}

// A good save goes back to the same page with ?saved=1, which shows the drawn
// note (OS-details-saved, OS-delivery-saved) with or without scripts. With
// scripts the address comes back in the answer (lib/dashboard/go-to.ts).
async function run(slugArg: string, tab: "details" | "delivery", form: FormData, save: typeof saveDetails): Promise<FormState> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  const res = await save(store, formToRaw(form));
  if (!res.ok) return res;
  revalidatePath(`/dashboard/${slug}`, "layout");
  revalidatePath(`/${slug}`, "layout");
  return goTo(`/dashboard/${slug}/settings/${tab}?saved=1`);
}

export async function saveDetailsAction(slugArg: string, _prev: FormState, form: FormData): Promise<FormState> {
  return run(slugArg, "details", form, saveDetails);
}

export async function saveDeliveryAction(slugArg: string, _prev: FormState, form: FormData): Promise<FormState> {
  return run(slugArg, "delivery", form, saveDelivery);
}
