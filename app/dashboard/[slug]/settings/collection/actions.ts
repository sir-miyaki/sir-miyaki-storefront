"use server";
// OC-settings' Save. Owner only: the store comes from the session and the
// slug, never from the browser. A good save opens OC-settings-saved.
import { revalidatePath } from "next/cache";
import { goTo } from "@/lib/dashboard/go-to";
import { requireStoreAccess } from "@/lib/platform";
import { formToRaw, type FormState } from "@/lib/dashboard/forms";
import { saveCollection } from "@/lib/dashboard/collection";
import { hit, rateLimitEnabled } from "@/lib/rate-limit";
import { TRACKING_LIMIT } from "@/lib/dashboard/order-tracking";

export async function saveCollectionAction(slugArg: string, _prev: FormState, form: FormData): Promise<FormState> {
  const slug = typeof slugArg === "string" && /^[a-z0-9-]{1,40}$/.test(slugArg) ? slugArg : "-";
  const { store, viewer } = await requireStoreAccess(slug, ["owner"]);
  // Not drawn: too many saves in a minute.
  if (rateLimitEnabled() && !hit(`collection-save:${viewer.id}`, TRACKING_LIMIT).ok) return { ok: false, message: "Too many tries. Wait a minute, then try again." };
  const res = await saveCollection(store.id, formToRaw(form));
  if (!res.ok) return res;
  revalidatePath(`/dashboard/${slug}`, "layout");
  revalidatePath(`/${slug}`, "layout");
  return goTo(`/dashboard/${slug}/settings/collection?saved=1`);
}
