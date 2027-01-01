"use server";
// ST-receipt's "Email me a copy" (a POST): EM-receipt goes again, with both
// PDFs, to the email on the shopper's account (the order's email for an order
// placed signed out), then ST-receipt-sent. The same access rule as the page,
// and a limit per visitor and per order (lib/shop/receipts.ts). Where the
// sender is on, only the one row it queued is sent straight away.
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { sendDueEmails, senderConfig } from "@/lib/email/send";
import { clientIp } from "@/lib/rate-limit";
import { signinPath } from "@/lib/shop/shopper-paths";
import { emailShopperCopy, receiptPath, SHOP_RECEIPT_COPY_KIND, shopperOrderAccess } from "@/lib/shop/receipts";
import { loadStore } from "@/lib/shop/store";

export async function emailCopyAction(slugArg: string, refArg: string): Promise<void> {
  const store = await loadStore(String(slugArg));
  if (!store || store.status !== "open") notFound();
  const reference = String(refArg);
  const access = await shopperOrderAccess(store, reference);
  if (!access.ok) {
    if (access.reason === "sign_in") redirect(signinPath(store.slug, receiptPath(store.slug, reference)));
    notFound();
  }
  const page = receiptPath(store.slug, access.ctx.order.reference);
  const res = await emailShopperCopy(access, clientIp(await headers()));
  if (!res.ok) redirect(res.reason === "too_many" ? `${page}?email=limit` : page);
  const config = senderConfig();
  if (config) {
    try {
      await sendDueEmails(config, undefined, SHOP_RECEIPT_COPY_KIND, [res.id]);
    } catch {
      // The row stays in the outbox; the sender tries again on its own.
      console.error("shopper receipt copy: send now skipped");
    }
  }
  redirect(`${page}?sent=1`);
}
