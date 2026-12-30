"use server";
// "Email them to <name> again" on the order page (FI-order, FI-emailed,
// FI-email-failed). Owner only. The email is queued in the outbox and, where
// the sender is on, only that one row is sent straight away, so the page can say whether it went.
import { redirect } from "next/navigation";
import { requireStoreAccess } from "@/lib/platform";
import { emailOrderAgain, ORDER_RECEIPT_AGAIN_KIND } from "@/lib/dashboard/order-documents";
import { sendDueEmails, senderConfig } from "@/lib/email/send";
import { revalidatePath } from "next/cache";
import { hit, rateLimitEnabled } from "@/lib/rate-limit";
import { DELIVERED_KIND, SHIPPED_KIND, TRACKING_LIMIT, markDelivered, markSent, parseSend } from "@/lib/dashboard/order-tracking";
import { COLLECTED_KIND, READY_KIND, markCollected, markReady } from "@/lib/dashboard/collection";

const clean = (v: unknown, re: RegExp) => (typeof v === "string" && re.test(v) ? v : "-");

export async function emailOrderAgainAction(slugArg: string, refArg: string): Promise<void> {
  const slug = clean(slugArg, /^[a-z0-9-]{1,40}$/);
  const ref = clean(refArg, /^[A-Za-z0-9-]{1,40}$/);
  const { store, viewer } = await requireStoreAccess(slug, ["owner"]);
  const page = `/dashboard/${slug}/orders/${ref}`;
  const res = await emailOrderAgain(store.id, ref, viewer.id);
  if (!res.ok) redirect(res.reason === "too_many" ? `${page}?email=limit` : page);
  const config = senderConfig();
  if (config) {
    try {
      await sendDueEmails(config, undefined, ORDER_RECEIPT_AGAIN_KIND, [res.id]);
    } catch {
      // The row stays in the outbox; the sender tries again on its own.
      console.error("order receipt: send now skipped");
    }
  }
  redirect(`${page}?emailed=1`);
}

/** FE-send's Mark as sent. Owner only (approved: only the owner marks an
 *  order sent or delivered). A refused form opens the dialog again with the
 *  problem under the tracking number. */
export async function markSentAction(slugArg: string, refArg: string, form: FormData): Promise<void> {
  const slug = clean(slugArg, /^[a-z0-9-]{1,40}$/);
  const ref = clean(refArg, /^[A-Za-z0-9-]{1,40}$/);
  const { store, viewer } = await requireStoreAccess(slug, ["owner"]);
  const page = `/dashboard/${slug}/orders/${ref}`;
  if (rateLimitEnabled() && !hit(`order-track:${viewer.id}`, TRACKING_LIMIT).ok) redirect(`${page}?email=limit`);
  const parsed = parseSend({ courier: form.get("courier"), tracking: form.get("tracking"), email: form.get("email") });
  if (!parsed.ok) redirect(`${page}?send=1&err=${parsed.error}&courier=${encodeURIComponent(parsed.courier)}`);
  const res = await markSent(store.id, ref, parsed.input);
  revalidatePath(`/dashboard/${slug}/orders`);
  if (!res.ok) redirect(`${page}?fulfil=refused`);
  if (res.mailId) await sendNow(SHIPPED_KIND, res.mailId);
  redirect(`${page}?sent=${res.mailId ? "emailed" : "1"}`);
}

/** Mark as delivered (not drawn). Owner only. */
export async function markDeliveredAction(slugArg: string, refArg: string): Promise<void> {
  const slug = clean(slugArg, /^[a-z0-9-]{1,40}$/);
  const ref = clean(refArg, /^[A-Za-z0-9-]{1,40}$/);
  const { store, viewer } = await requireStoreAccess(slug, ["owner"]);
  const page = `/dashboard/${slug}/orders/${ref}`;
  if (rateLimitEnabled() && !hit(`order-track:${viewer.id}`, TRACKING_LIMIT).ok) redirect(`${page}?email=limit`);
  const res = await markDelivered(store.id, ref);
  revalidatePath(`/dashboard/${slug}/orders`);
  if (res.ok && res.mailId) await sendNow(DELIVERED_KIND, res.mailId);
  redirect(`${page}?${res.ok ? "delivered=1" : "fulfil=refused"}`);
}

/** OC-order's Mark ready to collect (OC-ready, EM-collect-ready). Owner only. */
export async function markReadyAction(slugArg: string, refArg: string): Promise<void> {
  const slug = clean(slugArg, /^[a-z0-9-]{1,40}$/);
  const ref = clean(refArg, /^[A-Za-z0-9-]{1,40}$/);
  const { store, viewer } = await requireStoreAccess(slug, ["owner"]);
  const page = `/dashboard/${slug}/orders/${ref}`;
  if (rateLimitEnabled() && !hit(`order-track:${viewer.id}`, TRACKING_LIMIT).ok) redirect(`${page}?email=limit`);
  const res = await markReady(store.id, ref);
  revalidatePath(`/dashboard/${slug}/orders`);
  if (res.ok && res.mailId) await sendNow(READY_KIND, res.mailId);
  redirect(`${page}?${!res.ok ? "fulfil=refused" : res.mailId ? "ready=emailed" : "ready=1"}`);
}

/** OC-ready's Mark collected (OC-collected, EM-collected). Owner only. */
export async function markCollectedAction(slugArg: string, refArg: string): Promise<void> {
  const slug = clean(slugArg, /^[a-z0-9-]{1,40}$/);
  const ref = clean(refArg, /^[A-Za-z0-9-]{1,40}$/);
  const { store, viewer } = await requireStoreAccess(slug, ["owner"]);
  const page = `/dashboard/${slug}/orders/${ref}`;
  if (rateLimitEnabled() && !hit(`order-track:${viewer.id}`, TRACKING_LIMIT).ok) redirect(`${page}?email=limit`);
  const res = await markCollected(store.id, ref);
  revalidatePath(`/dashboard/${slug}/orders`);
  if (res.ok && res.mailId) await sendNow(COLLECTED_KIND, res.mailId);
  redirect(`${page}?${res.ok ? "collected=1" : "fulfil=refused"}`);
}

/** Where the sender is on, the email just queued goes now; otherwise (or on
 *  an error) the sender sends it on its own later. */
async function sendNow(kind: string, id: string): Promise<void> {
  const config = senderConfig();
  if (!config) return;
  try {
    await sendDueEmails(config, undefined, kind, [id]);
  } catch {
    console.error("order tracking: send now skipped");
  }
}
