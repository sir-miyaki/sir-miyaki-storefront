"use server";
// Server actions for Aisles / Categories (CT-list, CT-edit, CT-product).
// Each checks that the signed-in person is the store's owner (the
// store looked up from the slug, never from the browser) before saving, and
// every save is scoped to that store's id.
import { revalidatePath } from "next/cache";
import { goTo, type ActionTarget } from "@/lib/dashboard/go-to";
import { requireStoreAccess } from "@/lib/platform";
import { deleteGroup, hideGroup, moveGroup, reorderGroups, saveGroup, saveProductPlace } from "@/lib/dashboard/aisles";
import { aisleWords } from "@/lib/dashboard/aisle-words";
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
  const { store } = await requireStoreAccess(slug, ["owner"]);
  const ok = await reorderGroups(store, ids);
  if (ok) refresh(slug);
  return ok;
}

/** Save aisle (CT-edit); a good save opens CT-saved. idArg is null for a new one. */
export async function saveGroupAction(slugArg: string, idArg: string | null, _prev: FormState, form: FormData): Promise<FormState | ActionTarget> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  const res = await saveGroup(store, idArg === null ? null : cleanId(idArg), form, aisleWords(store.kind).save);
  if (!res.ok) return res;
  refresh(slug);
  return goTo(`/dashboard/${slug}/products/aisles?saved=${res.id}`);
}

/** Save product (CT-product); the drawing goes on to the list of aisles. */
export async function saveProductPlaceAction(slugArg: string, idArg: string, _prev: FormState, form: FormData): Promise<FormState | ActionTarget> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  const res = await saveProductPlace(store, cleanId(idArg), form);
  if (res.ok === false) return res;
  refresh(slug);
  return goTo(`/dashboard/${slug}/products/aisles`);
}

/** Move up / Move down on a CT-list row. Works without scripts (the 303);
 *  with them, the answer names the list (goTo). */
export async function moveGroupAction(slugArg: string, form: FormData): Promise<ActionTarget> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  if (await moveGroup(store, cleanId(form.get("id")), form.get("dir"))) refresh(slug);
  return goTo(`/dashboard/${slug}/products/aisles`);
}

/** CT-delete's "Delete aisle": back to the list; the products stay without one. */
export async function deleteGroupAction(slugArg: string, idArg: string): Promise<ActionTarget> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  if (await deleteGroup(store, cleanId(idArg))) refresh(slug);
  return goTo(`/dashboard/${slug}/products/aisles`);
}

/** CT-delete's "Hide it instead": the list with CT-saved-hidden's note. */
export async function hideGroupAction(slugArg: string, idArg: string): Promise<ActionTarget> {
  const slug = cleanSlug(slugArg);
  const id = cleanId(idArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  if (!(await hideGroup(store, id))) return goTo(`/dashboard/${slug}/products/aisles`);
  refresh(slug);
  return goTo(`/dashboard/${slug}/products/aisles?saved=${id}`);
}
