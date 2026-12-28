"use server";
// Server actions for Aisles / Categories (CT-list, CT-edit, CT-product).
// Each checks that the signed-in person is the store's owner or staff (the
// store looked up from the slug, never from the browser) before saving, and
// every save is scoped to that store's id.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStoreAccess } from "@/lib/platform";
import { reorderGroups, saveGroup, saveProductPlace } from "@/lib/dashboard/aisles";
import { groupWords } from "@/lib/shop/wording";
import type { FormState } from "@/lib/dashboard/forms";

function cleanSlug(slug: unknown): string {
  return typeof slug === "string" && /^[a-z0-9-]{1,40}$/.test(slug) ? slug : "-";
}
function cleanId(id: unknown): string {
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(id) ? id : "-";
}
function refresh(slug: string) {
  revalidatePath(`/dashboard/${slug}`, "layout");
  revalidatePath(`/${slug}`, "layout");
}

/** Drag to change the order (CT-list): the ids in their new order. */
export async function reorderAction(slugArg: string, ids: string[]): Promise<boolean> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner", "staff"]);
  const ok = await reorderGroups(store, ids);
  if (ok) refresh(slug);
  return ok;
}

/** Save aisle (CT-edit); a good save opens CT-saved. idArg is null for a new one. */
export async function saveGroupAction(slugArg: string, idArg: string | null, _prev: FormState, form: FormData): Promise<FormState> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner", "staff"]);
  const res = await saveGroup(store, idArg === null ? null : cleanId(idArg), form, groupWords(store.kind).one);
  if (!res.ok) return res;
  refresh(slug);
  redirect(`/dashboard/${slug}/products/aisles?saved=${res.id}`);
}

/** Save product (CT-product); the drawing goes on to the list of aisles. */
export async function saveProductPlaceAction(slugArg: string, idArg: string, _prev: FormState, form: FormData): Promise<FormState> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner", "staff"]);
  const res = await saveProductPlace(store, cleanId(idArg), form);
  if (res.ok === false) return res;
  refresh(slug);
  redirect(`/dashboard/${slug}/products/aisles`);
}
