"use server";
import { redirect } from "next/navigation";
import { storeTakesOrders } from "@/lib/billing";
import { isGroceryKind } from "@/lib/shop/grocery";
import { loadOrder } from "@/lib/shop/order";
import { reopenFailedOrder } from "@/lib/shop/payment-failed";
import { isReference } from "@/lib/shop/reference";
import { loadStore } from "@/lib/shop/store";
import { orderProvider } from "@/lib/store-payments";

/** GR-failed's "Try again on PayFast" (a POST): a Grocery order whose payment
 *  failed waits for payment again and its payment-failed email is taken
 *  back, then the shopper goes to the pay page. Opening a page never does
 *  this. Only PayFast's verified notice can still mark the order paid. */
export async function tryAgainAction(slug: string, reference: string): Promise<void> {
  const store = await loadStore(String(slug));
  if (!store || store.status !== "open" || !isReference(String(reference))) redirect("/");
  const order = await loadOrder(store.id, String(reference));
  if (!order) redirect(`/${store.slug}`);
  if (isGroceryKind(store.kind) && orderProvider(order) === "payfast" && order.status === "failed" && storeTakesOrders(store, store.subscription)) {
    await reopenFailedOrder({ id: order.id, storeId: store.id });
  }
  redirect(`/${store.slug}/pay/${order.reference}`);
}
