// Server-only data for GN-cart's "Delivery time" row and checkout's way link.
import { headers } from "next/headers";
import { readSlotChoice } from "./slot-choice";
import { slotLine } from "./slots";
import { checkSlot, nextSlot, storeSlots } from "./slots-data";
import { checkoutIpAllowed } from "./checkout-limit";

/**
 * GN-cart's "Delivery time" row: the shopper's kept time while it can still be
 * booked, otherwise the next open time; null (no row) when the store has no
 * times or none is open. Checked on the server within the checkout's
 * per-visitor limit, as the checkout page does.
 */
export async function bagDeliveryTime(store: {
  id: string;
  slug: string;
  slotCutoffMinute: number | null;
  slotClosedDays: string;
}): Promise<{ line: string; href: string } | null> {
  const slots = await storeSlots(store);
  if (!slots || !checkoutIpAllowed("store-slot", await headers())) return null;
  const now = new Date();
  const href = `/${store.slug}/checkout/slot`;
  const choice = await readSlotChoice(store.slug);
  if (choice) {
    const kept = await checkSlot(store.id, slots, choice.date, choice.slotId, now);
    if (kept.ok) return { line: slotLine(choice.date, kept.slot.startMinute, kept.slot.endMinute, now), href };
  }
  const next = await nextSlot(store.id, slots, now);
  return next ? { line: slotLine(next.date, next.slot.startMinute, next.slot.endMinute, now), href } : null;
}

/** The bag's "Collect, free" link opens checkout with ?way=collect (older links used ?how=collect). */
export function wantsCollect(query: Record<string, string | string[] | undefined>): boolean {
  return query.way === "collect" || query.how === "collect";
}
