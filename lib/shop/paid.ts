// Marks a store order paid or failed once its payment company has confirmed
// how the payment went (PayFast notices in lib/shop/itn.ts, Paystack checks in
// lib/shop/paystack.ts). Taking stock happens here, at the moment of payment.
import { prisma } from "@/lib/db";
import { queueStockEmail } from "@/lib/dashboard/stock-email";
import { queueShopReceipt } from "@/lib/shop/receipts";
import { queueOwnerNewOrder } from "./order-emails";

export interface PaidOrder {
  id: string;
  storeId: string;
  lines: Array<{ productId: string | null; size: string; colour?: string; qty: number }>;
}

/** Marks a waiting order paid and takes its stock, in one transaction. An
 *  order marked failed is paid too: a verified payment means the money was
 *  taken (PayFast can send COMPLETE after an earlier FAILED). Returns false
 *  when the order was neither: the status guard makes a repeated notice a
 *  no-op, even when two arrive at once, and never reopens a cancelled order. */
export async function markOrderPaid(
  order: PaidOrder,
  payment: { payfastPaymentId?: string | null; paystackTransactionId?: string | null },
): Promise<boolean> {
  const paid = await prisma.$transaction(async (tx) => {
    const marked = await tx.storeOrder.updateMany({
      where: { id: order.id, storeId: order.storeId, status: { in: ["pending_payment", "failed"] } },
      data: { status: "paid", paidAt: new Date(), ...payment },
    });
    if (marked.count !== 1) return false;
    for (const line of order.lines) {
      if (!line.productId) continue;
      if (line.size) {
        // A product sold in sizes: take the stock of the size bought, never below 0.
        const sized = { productId: line.productId, label: line.size, product: { storeId: order.storeId } };
        const takenSize = await tx.storeProductSize.updateMany({
          where: { ...sized, stock: { gte: line.qty } },
          data: { stock: { decrement: line.qty } },
        });
        if (takenSize.count === 0) await tx.storeProductSize.updateMany({ where: sized, data: { stock: 0 } });
      }
      if (line.colour) {
        // A colour with its own stock (PH-bag): take it too, never below 0.
        // A colour with no stock of its own (null) has no limit to take from.
        const coloured = { productId: line.productId, name: line.colour, stock: { not: null }, product: { storeId: order.storeId } };
        const takenColour = await tx.storeProductColour.updateMany({
          where: { ...coloured, stock: { gte: line.qty } },
          data: { stock: { decrement: line.qty } },
        });
        if (takenColour.count === 0) await tx.storeProductColour.updateMany({ where: coloured, data: { stock: 0 } });
      }
      // The product's own stock is the total across its sizes, so it goes down too.
      const taken = await tx.storeProduct.updateMany({
        where: { id: line.productId, storeId: order.storeId, stock: { gte: line.qty } },
        data: { stock: { decrement: line.qty } },
      });
      if (taken.count === 0) {
        await tx.storeProduct.updateMany({ where: { id: line.productId, storeId: order.storeId }, data: { stock: 0 } });
      }
    }
    return true;
  });
  if (paid) {
    // EM-owner-stock: never lets a mail problem undo a payment.
    try {
      await queueStockEmail(order.storeId, order.lines);
    } catch (err) {
      console.error("owner stock email not queued", err instanceof Error ? err.message : "unknown");
    }
    // EM-owner-new-order: once per order (its dedupeKey), only once it is paid.
    try {
      await queueOwnerNewOrder(order.id);
    } catch (err) {
      console.error("owner new order email not queued", err instanceof Error ? err.message : "unknown");
    }
    // EM-receipt: the shopper's own invoice and receipt, once per order
    // (the owner's "Email again" keeps EM-order-receipt).
    try {
      await queueShopReceipt(order.storeId, order.id);
    } catch (err) {
      console.error("order receipt email not queued", err instanceof Error ? err.message : "unknown");
    }
  }
  return paid;
}

/** Marks a waiting order failed. Returns false when it was no longer waiting. */
export async function markOrderFailed(order: { id: string; storeId: string }): Promise<boolean> {
  const failed = await prisma.storeOrder.updateMany({
    where: { id: order.id, storeId: order.storeId, status: "pending_payment" },
    data: { status: "failed" },
  });
  return failed.count === 1;
}

/** Adds a payment problem to the order's note for the owner, once. */
export async function notePayment(orderId: string, note: string): Promise<void> {
  const row = await prisma.storeOrder.findUnique({ where: { id: orderId }, select: { paymentNote: true } });
  if (!row) return;
  const notes = (row.paymentNote ?? "").split(",").filter(Boolean);
  if (notes.includes(note)) return;
  await prisma.storeOrder.update({ where: { id: orderId }, data: { paymentNote: [...notes, note].join(",") } });
}
