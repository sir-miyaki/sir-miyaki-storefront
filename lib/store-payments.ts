// Which payment company a store's checkout uses, PayFast or Paystack, and
// whether that company's account is ready to take payments.
import type { Store } from "@prisma/client";
import { storeMerchant } from "@/lib/store-pay";
import { storePaystack } from "@/lib/store-paystack";

export type PaymentProvider = "payfast" | "paystack";

/** The store's chosen payment company. Anything unknown counts as PayFast,
 *  the company every store had before Paystack was added. */
export function storeProvider(store: Pick<Store, "paymentProvider">): PaymentProvider {
  return store.paymentProvider === "paystack" ? "paystack" : "payfast";
}

/** The provider an order is paid through, fixed when it was placed. */
export function orderProvider(order: { paymentProvider: string }): PaymentProvider {
  return order.paymentProvider === "paystack" ? "paystack" : "payfast";
}

type PayStore = Pick<
  Store,
  "paymentProvider" | "payfastMerchantId" | "payfastMerchantKey" | "payfastPassphrase" | "paystackSecretKey" | "usePlatformSandbox"
>;

/** True when the store's chosen company can take a payment right now. */
export function storeCanTakePayments(store: PayStore): boolean {
  return storeProvider(store) === "paystack" ? storePaystack(store).creds !== null : storeMerchant(store).creds !== null;
}
