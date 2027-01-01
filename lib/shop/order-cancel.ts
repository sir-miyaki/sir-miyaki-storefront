// OR-cancel and OR-cancelled (second canvas, step 9): the store's owner
// cancels a paid order that hasn't been sent.
//
// The cancel itself: the order's row is locked (SELECT ... FOR UPDATE) inside
// one transaction, its status is checked again under the lock, and only then
// is it marked cancelled and its stock put back. A second cancel, or a
// "Mark as fulfilled" at the same moment, waits for the lock and then finds
// the order no longer paid, so stock goes back once.
//
// The refund: the drawings promise it ("Cancel order and refund R560",
// "R560 sent back through PayFast", "They refunded the full R560"), and since
// 1 Jan 2027 it is real (Tshepo: "Send it back"). The refund goes first,
// through lib/shop/refund.ts refundOrder (the order's row locked, the amount
// from the order's own total, a "sending" history line before the call): the
// order is cancelled, and its stock put back, only once the payment company
// accepted the refund. A refused or unclear answer cancels nothing and marks
// nothing refunded. A try left "sending" blocks another cancel until the
// owner checks it. ORDER_CANCEL=off shuts the steps (refundsOpen()).
import { prisma } from "@/lib/db";
import { refundOrder, type RefundFetcher } from "./refund";
import { refundsOpen } from "./refunds-open";
import { queueOrderCancelled } from "./order-emails";

/** OR-cancel's three answers, in the drawn order; the first is picked. */
export const ORDER_CANCEL_REASONS = [
  ["stock", "Out of stock"],
  ["asked", "The shopper asked"],
  ["other", "Something else"],
] as const;
export type OrderCancelReason = (typeof ORDER_CANCEL_REASONS)[number][0];

export function cleanOrderCancelReason(value: unknown): OrderCancelReason | null {
  return ORDER_CANCEL_REASONS.some(([code]) => code === value) ? (value as OrderCancelReason) : null;
}

/** Only a paid order that hasn't been sent can be cancelled ("Paid, not sent yet"). */
export const CANCELLABLE_STATUS = "paid";

/** The cancel steps are open unless ORDER_CANCEL=off (refundsOpen()). */
export function orderCancelOpen(env: NodeJS.ProcessEnv = process.env): boolean {
  return refundsOpen(env);
}

export type CancelResult = { ok: true; orderId: string } | { ok: false; reason: "not_found" | "not_cancellable" | "refund_failed" };

/** Cancels one paid order of this store: the refund first, then (only once
 *  the payment company accepted it) the cancel, in one locked transaction. */
export async function cancelOrder(
  storeId: string,
  reference: string,
  reason: OrderCancelReason,
  byUserId: string,
  now = new Date(),
  fetcher?: RefundFetcher,
): Promise<CancelResult> {
  if (!/^[A-Za-z0-9-]{1,40}$/.test(reference)) return { ok: false, reason: "not_found" };
  const found = await prisma.storeOrder.findFirst({ where: { reference, storeId }, select: { id: true, status: true } });
  if (!found) return { ok: false, reason: "not_found" };
  if (found.status !== CANCELLABLE_STATUS) return { ok: false, reason: "not_cancellable" };
  const refund = await refundOrder({
    storeId,
    orderId: found.id,
    kind: "cancel",
    byUserId,
    // The whole order back, from the server's own record.
    cents: (order) => order.totalCents,
    claim: async (tx, order, cents) => {
      if (order.status !== CANCELLABLE_STATUS || order.refundState !== null) return false;
      await tx.storeOrder.update({ where: { id: order.id }, data: { refundState: "sending", refundCents: cents } });
      return true;
    },
    fetcher,
    now,
  });
  if (!refund.ok) {
    if (refund.reason !== "failed") return { ok: false, reason: "not_cancellable" };
    // Refused or unclear: nothing cancelled, nothing marked refunded.
    await prisma.storeOrder.updateMany({ where: { id: found.id, refundState: "sending" }, data: { refundState: null, refundCents: null } });
    return { ok: false, reason: "refund_failed" };
  }
  const res = await prisma.$transaction(async (tx): Promise<CancelResult> => {
    const locked = await tx.$queryRaw<Array<{ id: string; status: string }>>`
      SELECT "id", "status" FROM "StoreOrder"
      WHERE "id" = ${found.id} AND "storeId" = ${storeId}
      FOR UPDATE`;
    const row = locked[0];
    if (!row) return { ok: false, reason: "not_found" };
    // The money went: that is recorded whatever else happened meanwhile.
    await tx.storeOrder.update({ where: { id: row.id }, data: { refundState: "sent" } });
    if (row.status !== CANCELLABLE_STATUS) return { ok: false, reason: "not_cancellable" };
    await tx.storeOrder.update({
      where: { id: row.id },
      data: { status: "cancelled", cancelledAt: now, cancelReason: reason },
    });
    const lines = await tx.storeOrderLine.findMany({ where: { orderId: row.id }, select: { productId: true, size: true, colour: true, qty: true } });
    for (const line of lines) {
      if (!line.productId || line.qty <= 0) continue;
      // The size bought, then the product's own total, as markOrderPaid took them.
      if (line.size) {
        await tx.storeProductSize.updateMany({
          where: { productId: line.productId, label: line.size, product: { storeId } },
          data: { stock: { increment: line.qty } },
        });
      }
      // The colour's own stock, where it keeps one (null: no limit, nothing to give back).
      if (line.colour) {
        await tx.storeProductColour.updateMany({
          where: { productId: line.productId, name: line.colour, stock: { not: null }, product: { storeId } },
          data: { stock: { increment: line.qty } },
        });
      }
      await tx.storeProduct.updateMany({ where: { id: line.productId, storeId }, data: { stock: { increment: line.qty } } });
    }
    return { ok: true, orderId: row.id };
  });
  if (res.ok) {
    // A mail problem never undoes the cancel.
    try {
      await queueOrderCancelled(res.orderId);
    } catch (err) {
      console.error("order cancelled email not queued", err instanceof Error ? err.message : "unknown");
    }
  }
  return res;
}

/** "Thabo" from "Thabo Pule". */
export function shopperFirst(name: string): string {
  return name.trim().split(/\s+/)[0]?.slice(0, 60) || "The shopper";
}

/** How many things the order holds (each line's quantity, added up). */
export function itemCount(lines: Array<{ qty: number }>): number {
  return lines.reduce((n, l) => n + Math.max(0, l.qty), 0);
}

/** OR-cancel's "The 2 items go back in stock." (one item is undrawn). */
export function backInStockLine(count: number): string {
  return count === 1 ? "The item goes back in stock." : `The ${count} items go back in stock.`;
}

/** OR-cancelled's "Both items are back in stock." (other counts are undrawn). */
export function backInStockDone(count: number): string {
  if (count === 1) return "The item is back in stock.";
  if (count === 2) return "Both items are back in stock.";
  return `All ${count} items are back in stock.`;
}

const SAST_MS = 2 * 3_600_000;
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Order · 19 Dec, 08:20": when the order was placed, South African time. */
export function orderKicker(createdAt: Date): string {
  const t = new Date(createdAt.getTime() + SAST_MS);
  const hh = String(t.getUTCHours()).padStart(2, "0");
  const mm = String(t.getUTCMinutes()).padStart(2, "0");
  return `Order · ${t.getUTCDate()} ${SHORT_MONTHS[t.getUTCMonth()]}, ${hh}:${mm}`;
}
