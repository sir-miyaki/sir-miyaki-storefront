"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { clientIp, hit, rateLimitEnabled } from "@/lib/rate-limit";
import { parseLinesField, placeOrder } from "@/lib/shop/checkout";
import type { CheckoutState } from "@/components/storefront/CheckoutForm";

// Roomy for people (many shoppers can share one mobile address), tight for scripts.
const CHECKOUT_PER_IP = { limit: 60, windowMs: 10 * 60_000 };
const CHECKOUT_PER_STORE = { limit: 20, windowMs: 10 * 60_000 };

const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

/** Places the order from the checkout form, then sends the shopper to pay. */
export async function checkoutAction(slug: string, _prev: CheckoutState, formData: FormData): Promise<CheckoutState> {
  if (rateLimitEnabled()) {
    const ip = clientIp(await headers());
    if (!hit(`store-checkout:${ip}`, CHECKOUT_PER_IP).ok || !hit(`store-checkout:${ip}:${slug}`, CHECKOUT_PER_STORE).ok) {
      return { error: "Too many orders from here just now. Please wait a few minutes and try again." };
    }
  }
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
