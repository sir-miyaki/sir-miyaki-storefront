// Discount codes at a Grocery checkout (GR-checkout-code, approved). The code
// is checked on the server every time: when the shopper presses Apply, and
// again when the order is placed, which is what counts. One code per order;
// it only takes a share off the items, never the delivery fee.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { HOLD_MS } from "./slots-data";
import { CODE_ERROR, MAX_PERCENT, normalizeCode } from "./discount-words";

export type CodeCheck = { ok: true; code: string; percentOff: number } | { ok: false; error: string };

/** Whether this store's code can be used now, by this email when known. */
export async function checkCode(
  storeId: string,
  raw: unknown,
  email: string | null,
  now: Date,
  db: Prisma.TransactionClient = prisma,
): Promise<CodeCheck> {
  const code = normalizeCode(raw);
  if (!code) return { ok: false, error: CODE_ERROR };
  const found = await db.discountCode.findUnique({ where: { storeId_code: { storeId, code } } });
  if (!found || !found.active || (found.expiresAt && found.expiresAt.getTime() <= now.getTime())) return { ok: false, error: CODE_ERROR };
  if (found.usesPerEmail !== null && email) {
    // Paid orders, and waiting ones still holding the code (like a delivery
    // time's hold), so two orders placed at once can't both use it.
    const used = await db.storeOrder.count({
      where: {
        storeId,
        discountCode: code,
        email: email.trim().toLowerCase(),
        OR: [
          { status: { in: ["paid", "fulfilled"] } },
          { status: "pending_payment", createdAt: { gt: new Date(now.getTime() - HOLD_MS) } },
        ],
      },
    });
    if (used >= found.usesPerEmail) return { ok: false, error: CODE_ERROR };
  }
  return { ok: true, code, percentOff: Math.max(0, Math.min(MAX_PERCENT, found.percentOff)) };
}


/** Inside a transaction: locks the code's row until it ends, so the count of
 *  its uses and the new order's insert are one step. */
export async function lockCode(db: Prisma.TransactionClient, storeId: string, raw: unknown): Promise<void> {
  const code = normalizeCode(raw);
  if (code) await db.$queryRaw`SELECT "id" FROM "DiscountCode" WHERE "storeId" = ${storeId} AND "code" = ${code} FOR UPDATE`;
}

/** When a verified payment arrives for an order with a code: whether other
 *  paid orders from the same email have already used up its limit (another
 *  order with it was paid first). The payment is kept either way. */
export async function codeOverLimit(order: { id: string; storeId: string; email: string; discountCode: string | null }): Promise<boolean> {
  if (!order.discountCode) return false;
  const found = await prisma.discountCode.findUnique({ where: { storeId_code: { storeId: order.storeId, code: order.discountCode } } });
  if (!found || found.usesPerEmail === null) return false;
  const paid = await prisma.storeOrder.count({
    where: {
      storeId: order.storeId,
      discountCode: order.discountCode,
      email: order.email.trim().toLowerCase(),
      status: { in: ["paid", "fulfilled"] },
      id: { not: order.id },
    },
  });
  return paid >= found.usesPerEmail;
}
