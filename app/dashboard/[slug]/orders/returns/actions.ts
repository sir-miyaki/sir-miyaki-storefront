"use server";
// The owner's return steps (OR-return, OR-decline, OR-refund,
// OR-refund-failed): the store's owner only, a few tries per person and per
// store in ten minutes (each emails the shopper). Every step moves the
// request one step only (lib/shop/returns.ts). The refund sends money back
// through the store's own PayFast or Paystack (lib/shop/refund.ts); the
// amount comes from the server's record, never the form. Every step does
// nothing while ORDER_CANCEL=off shuts refunds (refundsOpen()).
import { revalidatePath } from "next/cache";
import { goTo, type ActionTarget } from "@/lib/dashboard/go-to";
import { requireStoreAccess } from "@/lib/platform";
import { hit, LIMITS, rateLimitEnabled } from "@/lib/rate-limit";
import { refundsOpen } from "@/lib/shop/refund";
import { approveReturn, declineReturn, markRefundedByOwner, refundReturn, TOO_LONG } from "@/lib/shop/returns";
import { cleanReturnId, cleanSlug, returnPath, returnsPath } from "./owner-frame";

async function owner(slugArg: string, idArg: string) {
  const slug = cleanSlug(slugArg);
  const id = cleanReturnId(idArg);
  const { store, viewer } = await requireStoreAccess(slug, ["owner"]);
  // Shut with refunds: every step does nothing (its pages answer 404).
  let allowed = refundsOpen();
  if (allowed && rateLimitEnabled()) {
    const person = hit(`return-step:${viewer.id}`, LIMITS.returnStep).ok;
    const shop = hit(`return-step-store:${store.id}`, LIMITS.returnStep).ok;
    allowed = person && shop;
  }
  const page = returnPath(slug, id);
  const done = () => {
    revalidatePath(returnsPath(slug), "layout");
    revalidatePath(`/${slug}`, "layout");
  };
  return { store, viewer, id, page, allowed, done };
}

/** OR-return's "Approve the return". */
export async function approveReturnAction(slugArg: string, idArg: string, form: FormData): Promise<ActionTarget> {
  const { store, id, page, allowed, done } = await owner(slugArg, idArg);
  if (!allowed) return goTo(page);
  // "Refund now" only while refunds are open; otherwise the drawn default.
  const when = form.get("when") === "now" && refundsOpen() ? "now" : "back";
  const res = await approveReturn(store.id, id, when);
  done();
  if (res.ok && when === "now") return goTo(`${page}/refund`);
  return goTo(page);
}

/** OR-decline's "Send and decline". A missing or too long message comes
 *  back to the form with its error (?e=message or ?e=long). */
export async function declineReturnAction(slugArg: string, idArg: string, form: FormData): Promise<ActionTarget> {
  const { store, id, page, allowed, done } = await owner(slugArg, idArg);
  if (!allowed) return goTo(`${page}/decline`);
  const res = await declineReturn(store.id, id, { reason: form.get("reason"), message: form.get("message") });
  if (!res.ok && res.errors) return goTo(`${page}/decline?e=${res.errors.message === TOO_LONG ? "long" : res.errors.message ? "message" : "reason"}`);
  done();
  return goTo(res.ok ? `${page}?done=1` : page);
}

/** OR-refund's "Refund … through …" (shut while refunds are). */
export async function refundReturnAction(slugArg: string, idArg: string, form: FormData): Promise<ActionTarget> {
  const { store, viewer, id, page, allowed, done } = await owner(slugArg, idArg);
  if (!refundsOpen()) return goTo(page);
  if (!allowed) return goTo(`${page}/refund`);
  const res = await refundReturn(store.id, id, { delivery: form.get("delivery") === "on", restock: form.get("restock") === "on", note: form.get("note") }, viewer.id);
  done();
  if (res.ok) return goTo(`${page}?done=1`);
  return goTo(res.reason === "failed" ? `${page}/refund?failed=1` : res.reason === "note" ? `${page}/refund?e=long` : `${page}/refund`);
}

/** OR-refund-failed's Try again, with the choices of the first try. */
export async function retryRefundAction(slugArg: string, idArg: string): Promise<ActionTarget> {
  const { store, viewer, id, page, allowed, done } = await owner(slugArg, idArg);
  if (!refundsOpen()) return goTo(page);
  if (!allowed) return goTo(`${page}/refund?failed=1`);
  const res = await refundReturn(store.id, id, "saved", viewer.id);
  done();
  if (res.ok) return goTo(`${page}?done=1`);
  return goTo(`${page}/refund?failed=1`);
}

/** OR-refund-failed's "I refunded in PayFast". */
export async function refundedByOwnerAction(slugArg: string, idArg: string): Promise<ActionTarget> {
  const { store, id, page, allowed, done } = await owner(slugArg, idArg);
  if (!refundsOpen()) return goTo(page);
  if (!allowed) return goTo(`${page}/refund?failed=1`);
  const res = await markRefundedByOwner(store.id, id);
  done();
  return goTo(res.ok ? `${page}?done=1` : `${page}/refund?failed=1`);
}
