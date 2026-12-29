// EM-payment-failed: sent once, and only if the shopper leaves without
// trying again. It follows the plan-failed email's pattern (lib/billing.ts
// chargeFailed + queuePlanFailed: one row per payment, a dedupe key so a
// repeated PayFast notice can't queue it twice) and the trial reminder's
// (a row that waits in the outbox, taken back while no server holds it):
//  - PayFast's FAILED notice queues it to go LEAVE_MS later, once per order.
//  - Trying again (the pay page) or a payment that goes through takes the
//    waiting row back. A later failure puts the same row back in the queue,
//    so the shopper still gets at most one.
import { prisma } from "@/lib/db";
import { paymentFailedEmail } from "@/lib/email/shopper-emails";
import { formatRand } from "@/lib/plans";
import { publicUrl } from "@/lib/secret";
import { isGroceryKind } from "./grocery";
import { safeEmail } from "./theme";

/** How long a shopper has to try again before the email goes. */
export const LEAVE_MS = 30 * 60_000;
export const PAYMENT_FAILED_KIND = "payment_failed";

const keyFor = (orderId: string) => `${PAYMENT_FAILED_KIND}:${orderId}`;

/** After a verified FAILED notice for a Grocery store's order. */
export async function queuePaymentFailed(orderId: string, now = new Date()): Promise<void> {
  const order = await prisma.storeOrder.findUnique({ where: { id: orderId }, include: { store: true } });
  if (!order || order.status !== "failed" || !isGroceryKind(order.store.kind)) return;
  const site = publicUrl().replace(/\/+$/, "");
  const email = paymentFailedEmail(
    {
      storeName: order.store.name,
      firstName: order.name.trim().split(/\s+/)[0] ?? "",
      reference: order.reference,
      subtotal: formatRand(order.subtotalCents),
      delivery: formatRand(order.deliveryCents),
      discount: order.discountCode && order.discountCents > 0 ? { code: order.discountCode, amount: formatRand(order.discountCents) } : null,
      total: formatRand(order.totalCents),
      payUrl: `${site}/${order.store.slug}/pay/${order.reference}`,
    },
    site,
  );
  const sendAfter = new Date(now.getTime() + LEAVE_MS);
  const dedupeKey = keyFor(order.id);
  // A row taken back because they tried again (never sent) waits again.
  const again = await prisma.emailOutbox.updateMany({
    where: { dedupeKey, sentAt: null, lastError: "tried_again" },
    data: { failedAt: null, lastError: null, sendAfter, subject: email.subject, body: email.text, html: email.html, sendAttempts: 0 },
  });
  if (again.count > 0) return;
  await prisma.emailOutbox.createMany({
    data: [
      {
        to: order.email,
        storeId: order.storeId,
        kind: PAYMENT_FAILED_KIND,
        subject: email.subject,
        body: email.text,
        html: email.html,
        dedupeKey,
        replyTo: safeEmail(order.store.contactEmail),
        sendAfter,
      },
    ],
    skipDuplicates: true,
  });
}

/** The shopper tried again, or paid: the waiting email is taken back, only
 *  while no server is sending it. */
export async function holdPaymentFailed(orderId: string, now = new Date()): Promise<void> {
  await prisma.emailOutbox.updateMany({
    where: { dedupeKey: keyFor(orderId), sentAt: null, failedAt: null, OR: [{ sendingUntil: null }, { sendingUntil: { lt: now } }] },
    data: { failedAt: now, lastError: "tried_again", sendingUntil: null },
  });
}

/** "Try again on PayFast" (GR-failed, EM-payment-failed): a Grocery order
 *  whose payment failed waits for payment again, and the waiting email is
 *  taken back. Only PayFast's verified notice can still mark it paid. */
export async function reopenFailedOrder(order: { id: string; storeId: string }, now = new Date()): Promise<boolean> {
  const reopened = await prisma.storeOrder.updateMany({
    where: { id: order.id, storeId: order.storeId, status: "failed" },
    data: { status: "pending_payment" },
  });
  if (reopened.count === 1) await holdPaymentFailed(order.id, now);
  return reopened.count === 1;
}
