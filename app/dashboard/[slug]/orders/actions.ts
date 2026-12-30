"use server";
// "Email them to <name> again" on the order page (FI-order, FI-emailed,
// FI-email-failed). Owner only. The email is queued in the outbox and, where
// the sender is on, only that one row is sent straight away, so the page can say whether it went.
import { redirect } from "next/navigation";
import { requireStoreAccess } from "@/lib/platform";
import { emailOrderAgain, ORDER_RECEIPT_AGAIN_KIND } from "@/lib/dashboard/order-documents";
import { sendDueEmails, senderConfig } from "@/lib/email/send";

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
