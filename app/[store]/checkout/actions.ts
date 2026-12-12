"use server";
import { redirect } from "next/navigation";
import { parseLinesField, placeOrder } from "@/lib/shop/checkout";
import type { CheckoutState } from "@/components/storefront/CheckoutForm";

const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

/** Places the order from the checkout form, then sends the shopper to pay. */
export async function checkoutAction(slug: string, _prev: CheckoutState, formData: FormData): Promise<CheckoutState> {
  const result = await placeOrder(String(slug), {
    name: text(formData.get("name")),
    email: text(formData.get("email")),
    phone: text(formData.get("phone")),
    address: text(formData.get("address")),
    lines: parseLinesField(formData.get("lines")),
  });
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors };
  // placeOrder only succeeds for a real store, so the slug is a checked store address.
  redirect(`/${slug}/pay/${result.reference}`);
}
