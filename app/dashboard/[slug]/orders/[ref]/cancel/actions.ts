"use server";
// OR-cancel's "Cancel order and refund": the store's owner only, and only
// for a paid order that hasn't been sent (lib/shop/order-cancel.ts locks the
// order, checks it again and puts the stock back once). No money moves here.
import { revalidatePath } from "next/cache";
import { goTo, type ActionTarget } from "@/lib/dashboard/go-to";
import { requireStoreAccess } from "@/lib/platform";
import { hit, LIMITS, rateLimitEnabled } from "@/lib/rate-limit";
import { cancelOrder, cleanOrderCancelReason, orderCancelOpen } from "@/lib/shop/order-cancel";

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
  const res = await cancelOrder(store.id, ref, reason);
  revalidatePath(`/dashboard/${slug}/orders`, "layout");
  revalidatePath(`/${slug}`, "layout");
  return goTo(res.ok ? `${page}?done=1` : page);
}
