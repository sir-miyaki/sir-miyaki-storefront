// Discount codes at a Grocery checkout (GR-checkout-code, approved). The code
// is checked on the server every time: when the shopper presses Apply, and
// again when the order is placed, which is what counts. One code per order;
// it only takes a share off the items, never the delivery fee.
import { prisma } from "@/lib/db";
import { CODE_ERROR, MAX_PERCENT, normalizeCode } from "./discount-words";

export type CodeCheck = { ok: true; code: string; percentOff: number } | { ok: false; error: string };

/** Whether this store's code can be used now, by this email when known. */
export async function checkCode(storeId: string, raw: unknown, email: string | null, now: Date): Promise<CodeCheck> {
  const code = normalizeCode(raw);
  if (!code) return { ok: false, error: CODE_ERROR };
  const found = await prisma.discountCode.findUnique({ where: { storeId_code: { storeId, code } } });
  if (!found || !found.active || (found.expiresAt && found.expiresAt.getTime() <= now.getTime())) return { ok: false, error: CODE_ERROR };
  if (found.usesPerEmail !== null && email) {
    const used = await prisma.storeOrder.count({
      where: { storeId, discountCode: code, email: email.trim().toLowerCase(), status: { in: ["paid", "fulfilled"] } },
    });
    if (used >= found.usesPerEmail) return { ok: false, error: CODE_ERROR };
  }
  return { ok: true, code, percentOff: Math.max(0, Math.min(MAX_PERCENT, found.percentOff)) };
}

