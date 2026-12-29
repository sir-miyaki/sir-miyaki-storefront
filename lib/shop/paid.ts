// Marks a store order paid or failed once its payment company has confirmed
// how the payment went (PayFast notices in lib/shop/itn.ts, Paystack checks in
// lib/shop/paystack.ts). Taking stock happens here, at the moment of payment.
import { prisma } from "@/lib/db";
import { queueStockEmail } from "@/lib/dashboard/stock-email";

export interface PaidOrder {
  id: string;
  storeId: string;
  lines: Array<{ productId: string | null; size: string; qty: number }>;
}

/** Marks a waiting order paid and takes its stock, in one transaction.
 *  Returns false when the order was no longer waiting for payment: the status
 *  guard makes a repeated notice a no-op, even when two arrive at once. */
export async function markOrderPaid(
  order: PaidOrder,
  payment: { payfastPaymentId?: string | null; paystackTransactionId?: string | null },
): Promise<boolean> {
  const paid = await prisma.$transaction(async (tx) => {
    const marked = await tx.storeOrder.updateMany({
      where: { id: order.id, storeId: order.storeId, status: "pending_payment" },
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
