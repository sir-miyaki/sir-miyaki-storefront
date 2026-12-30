// The one place money would move for a refund (step 12: OR-refund,
// OR-refunded, OR-refund-failed, EM-refunded).
//
// No refund call is built: PayFast's refund call doesn't work in its sandbox
// and can't refund debit cards, and Tshepo hasn't decided how refunds should
// work. So sendRefund never calls PayFast or Paystack and always answers
// "not available"; the refund flow (lib/shop/returns.ts) treats that exactly
// like a refused refund (OR-refund-failed) and marks nothing refunded.
//
// The refund steps, and the order cancel steps whose drawn words also say the
// money went back, stay shut behind one switch: refundsOpen().
import { orderCancelOpen } from "./order-cancel";

/** The refund steps (Refund buttons, OR-refund, "Refund now") and the cancel
 *  steps are open only with ORDER_CANCEL=on (tests; never on a live store
 *  until a real refund exists). One switch for both. */
export function refundsOpen(env: NodeJS.ProcessEnv = process.env): boolean {
  return orderCancelOpen(env);
}

export type RefundAnswer = { ok: true } | { ok: false; reason: "not_available" | "refused"; code: string };

/** Asks the order's payment company to send `cents` back. Today it never
 *  does: it always answers "not available", and it never makes a call. */
export async function sendRefund(order: { reference: string; paymentProvider: string }, cents: number): Promise<RefundAnswer> {
  void order;
  void cents;
  return { ok: false, reason: "not_available", code: "not_available" };
}
