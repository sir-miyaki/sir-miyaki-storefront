"use server";
// The mailing list page's remove button. Only the store's owner may use it,
// and the store comes from the slug and the session, never from the browser.
import { revalidatePath } from "next/cache";
import { goTo, type ActionTarget } from "@/lib/dashboard/go-to";
import { requireStoreAccess } from "@/lib/platform";
import { removeSubscriber } from "@/lib/dashboard/subscribers";

function cleanSlug(slug: unknown): string {
  return typeof slug === "string" && /^[a-z0-9-]{1,40}$/.test(slug) ? slug : "-";
}

function cleanId(id: unknown): string {
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : "-";
}

export async function removeSubscriberAction(slugArg: string, idArg: string): Promise<ActionTarget> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  const removed = await removeSubscriber(store.id, cleanId(idArg));
  revalidatePath(`/dashboard/${slug}/mailing-list`);
  return goTo(`/dashboard/${slug}/mailing-list?${removed ? "removed=1" : "gone=1"}`);
}
