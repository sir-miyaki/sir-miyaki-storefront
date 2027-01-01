"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { clientIp, hit, rateLimitEnabled } from "@/lib/rate-limit";
import { parseLinesField, placeOrder } from "@/lib/shop/checkout";
import { CHECKOUT_PER_IP } from "@/lib/shop/checkout-limit";
import { checkCode } from "@/lib/shop/discount";
import { CODE_ERROR } from "@/lib/shop/discount-words";
import { isShelfKind } from "@/lib/shop/grocery";
import { loadStore } from "@/lib/shop/store";
import { getShopper } from "@/lib/shop/shopper-auth";
import type { CheckoutState } from "@/components/storefront/CheckoutForm";
import type { CodeAnswer } from "@/components/storefront/grocery-checkout/GroceryCheckoutForm";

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
    // A Grocery checkout's extras (other stores' forms don't send them).
    how: text(formData.get("how")) === "collect" ? "collect" : "deliver",
    slotDate: text(formData.get("slotDate")).slice(0, 10),
    slotId: text(formData.get("slotId")).slice(0, 40),
    code: text(formData.get("code")).slice(0, 40),
    // A gift store's gift choice (step 16); priced by placeOrder.
    ...(formData.get("gift") !== null ? { gift: parseLinesField(formData.get("gift")) } : {}),
    prefs: parseLinesField(formData.get("prefs")),
  }, { shopperId: (await getShopper(String(slug)))?.id ?? null });
  if (!result.ok) return { error: result.error, fieldErrors: result.fieldErrors };
  // placeOrder only succeeds for a real store, so the slug is a checked store address.
  redirect(`/${slug}/pay/${result.reference}`);
}

const CODE_PER_IP = { limit: 30, windowMs: 10 * 60_000 };

/** GR-checkout-code's Apply: whether a code works in this Grocery store now.
 *  Placing the order checks it again; this only shows it applied. */
export async function applyCodeAction(slug: string, code: string, email: string): Promise<CodeAnswer> {
  if (rateLimitEnabled()) {
    const ip = clientIp(await headers());
    if (!hit(`store-code:${ip}`, CODE_PER_IP).ok) return { ok: false, error: CODE_ERROR };
  }
  const store = await loadStore(String(slug));
  if (!store || store.status !== "open" || !isShelfKind(store.kind)) return { ok: false, error: CODE_ERROR };
  const mail = typeof email === "string" && email.length <= 254 ? email.trim().toLowerCase() : "";
  return checkCode(store.id, typeof code === "string" ? code : "", mail || null, new Date());
}
