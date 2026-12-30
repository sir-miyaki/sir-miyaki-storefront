"use server";
// RV-one's "Approve and show it" (then RV-approved) and "Hide it" (back to
// RV-list). The person must be the store's owner, checked from the server
// session against the store in the address; the review must be this store's
// and still waiting, and it moves one step only (lib/shop/reviews.ts).
import { revalidatePath } from "next/cache";
import { goTo, type ActionTarget } from "@/lib/dashboard/go-to";
import { requireStoreAccess } from "@/lib/platform";
import { SHOPPER_ERRORS } from "@/lib/shop/shopper-words";
import { decideReview, isReviewId, reviewDecideAllowed } from "@/lib/shop/reviews";

export type DecideState = { error: string | null; reply: string };

function cleanSlug(slug: unknown): string {
  return typeof slug === "string" && /^[a-z0-9-]{1,40}$/.test(slug) ? slug : "-";
}

export async function decideReviewAction(slugArg: string, idArg: string, _prev: DecideState, form: FormData): Promise<DecideState | ActionTarget> {
  const slug = cleanSlug(slugArg);
  const id = isReviewId(String(idArg)) ? String(idArg) : "-";
  const { viewer, store } = await requireStoreAccess(slug, ["owner"]);
  const base = `/dashboard/${store.slug}/products/reviews`;
  const replyRaw = form.get("reply");
  const reply = typeof replyRaw === "string" ? replyRaw.slice(0, 1000) : "";
  if (!reviewDecideAllowed(viewer.id, store.id)) return { error: SHOPPER_ERRORS.tooMany, reply };
  const decision = form.get("do") === "hide" ? "hide" : "approve";
  const res = await decideReview(store.id, id, decision, reply);
  if (!res.ok) return { error: res.error, reply };
  if (res.moved) {
    revalidatePath(`/dashboard/${store.slug}`, "layout");
    revalidatePath(`/${store.slug}`, "layout");
  }
  if (decision === "approve" && res.moved) return goTo(`${base}/${id}?approved=1`);
  return goTo(base);
}
