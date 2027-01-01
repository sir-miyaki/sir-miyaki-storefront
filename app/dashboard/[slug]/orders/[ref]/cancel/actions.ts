"use server";
// OR-cancel's "Cancel order and refund": the store's owner only, and only
// for a paid order that hasn't been sent (lib/shop/order-cancel.ts locks the
// order, sends the refund through the store's own PayFast or Paystack, and
// only once it was accepted cancels and puts the stock back once).
import { revalidatePath } from "next/cache";
import { goTo, type ActionTarget } from "@/lib/dashboard/go-to";
import { requireStoreAccess } from "@/lib/platform";
import { hit, LIMITS, rateLimitEnabled } from "@/lib/rate-limit";
import { cancelOrder, cleanOrderCancelReason, confirmCancelRefund, orderCancelOpen } from "@/lib/shop/order-cancel";

const cleanSlug = (v: unknown) => (typeof v === "string" && /^[a-z0-9-]{1,40}$/.test(v) ? v : "-");
const cleanRef = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9-]{1,40}$/.test(v) ? v : "-");

export async function cancelOrderAction(slugArg: string, refArg: string, form: FormData): Promise<ActionTarget> {
  const slug = cleanSlug(slugArg);
  const ref = cleanRef(refArg);
  const { store, viewer } = await requireStoreAccess(slug, ["owner"]);
  const order = `/dashboard/${slug}/orders/${encodeURIComponent(ref)}`;
  const page = `${order}/cancel`;
  if (!orderCancelOpen()) return goTo(order);
  // It sends the shopper an email: a few tries per owner and per store in ten minutes.
  if (rateLimitEnabled()) {
    const person = hit(`order-cancel:${viewer.id}`, LIMITS.orderCancel).ok;
    const shop = hit(`order-cancel-store:${store.id}`, LIMITS.orderCancel).ok;
    if (!person || !shop) return goTo(page);
  }
  const reason = cleanOrderCancelReason(form.get("reason"));
  if (!reason) return goTo(page);
  const res = await cancelOrder(store.id, ref, reason, viewer.id);
  revalidatePath(`/dashboard/${slug}/orders`, "layout");
  revalidatePath(`/${slug}`, "layout");
  return goTo(res.ok ? `${page}?done=1` : res.reason === "refund_failed" ? `${page}?failed=1` : page);
}

/** OR-cancel's "I refunded in PayFast" for a PayFast cancel whose refund
 *  answer is unclear: the owner only, rate limited; no refund call is made. */
export async function confirmCancelRefundAction(slugArg: string, refArg: string): Promise<ActionTarget> {
  const slug = cleanSlug(slugArg);
  const ref = cleanRef(refArg);
  const { store, viewer } = await requireStoreAccess(slug, ["owner"]);
  const order = `/dashboard/${slug}/orders/${encodeURIComponent(ref)}`;
  const page = `${order}/cancel`;
  if (!orderCancelOpen()) return goTo(order);
  if (rateLimitEnabled()) {
    const person = hit(`order-cancel:${viewer.id}`, LIMITS.orderCancel).ok;
    const shop = hit(`order-cancel-store:${store.id}`, LIMITS.orderCancel).ok;
    if (!person || !shop) return goTo(page);
  }
  const res = await confirmCancelRefund(store.id, ref, viewer.id);
  revalidatePath(`/dashboard/${slug}/orders`, "layout");
  revalidatePath(`/${slug}`, "layout");
  return goTo(res.ok ? `${page}?done=1` : page);
}
