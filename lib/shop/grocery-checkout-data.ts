// What a Grocery store's checkout pages read on the server: the store's
// delivery times laid out for GN-slot, and a signed-in shopper's details and
// default address for GN-checkout's fields.
import { prisma } from "@/lib/db";
import { getShopper } from "./shopper-auth";
import { dayName, dayTab, slotNote, slotRange } from "./slots";
import { slotDays, type StoreSlots } from "./slots-data";

export interface PickerDayData {
  date: string;
  tab: { name: string; date: string };
  summaryDay: string;
  slots: Array<{ id: string; label: string; state: "open" | "few" | "full" }>;
}

export async function pickerDays(storeId: string, s: StoreSlots, now: Date): Promise<{ days: PickerDayData[]; note: string }> {
  const days = await slotDays(storeId, s, now);
  return {
    days: days.map((d) => ({
      date: d.date,
      tab: dayTab(d.date, now),
      summaryDay: dayName(d.date, now),
      slots: d.slots.map((x) => ({ id: x.id, label: slotRange(x.startMinute, x.endMinute), state: x.state })),
    })),
    note: slotNote(s.rules),
  };
}

export interface CheckoutPrefill {
  email: string;
  phone: string;
  name: string;
  street: string;
  city: string;
  code: string;
  province: string;
  /** "To 14 Example Street, Melville." (GN-slot's card). */
  addressLine: string | null;
}

/** A signed-in shopper's details and default (else newest) saved address. */
export async function checkoutPrefill(slug: string): Promise<CheckoutPrefill | null> {
  const shopper = await getShopper(slug);
  if (!shopper) return null;
  const address = await prisma.shopperAddress.findFirst({
    where: { shopperId: shopper.id, storeId: shopper.storeId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
  const street = address ? [address.street, address.complex, address.suburb].filter((v) => v && v.trim()).join(", ") : "";
  return {
    email: shopper.email,
    phone: address?.phone || shopper.phone || "",
    name: address?.recipient || `${shopper.firstName} ${shopper.lastName}`.trim(),
    street,
    city: address?.city ?? "",
    code: address?.postalCode ?? "",
    province: address?.province ?? "",
    addressLine: address ? `To ${[address.street, address.suburb].filter((v) => v.trim()).join(", ")}.` : null,
  };
}
