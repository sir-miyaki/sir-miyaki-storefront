"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { checkoutIpAllowed } from "@/lib/shop/checkout-limit";
import { isGroceryKind } from "@/lib/shop/grocery";
import { saveSlotChoice } from "@/lib/shop/slot-choice";
import { checkSlot, storeSlots } from "@/lib/shop/slots-data";
import { loadStore } from "@/lib/shop/store";
import type { SlotFormState } from "@/components/storefront/grocery-checkout/SlotPicker";

const SLOT_BUSY = "Too many tries from here just now. Please wait a few minutes and try again.";
const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

/** GN-slot's "Keep this time": checks the time can still be booked, keeps it
 *  for checkout and goes back to the bag. */
export async function keepSlotAction(slug: string, _prev: SlotFormState, formData: FormData): Promise<SlotFormState> {
  if (!checkoutIpAllowed("store-slot", await headers())) return { error: SLOT_BUSY };
  const store = await loadStore(String(slug));
  if (!store || store.status !== "open" || !isGroceryKind(store.kind)) return { error: "We couldn't find this store." };
  const slots = await storeSlots(store);
  if (!slots) return { error: "This store has no delivery times." };
  const date = text(formData.get("date"));
  const check = await checkSlot(store.id, slots, date, text(formData.get("slotId")), new Date());
  if (!check.ok) return { error: check.error };
  await saveSlotChoice(store.slug, { date, slotId: check.slot.id });
  redirect(`/${store.slug}/cart`);
}
