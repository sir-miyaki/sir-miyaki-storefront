// The delivery time a Grocery shopper picked on GN-slot, kept in a cookie for
// this store's pages until checkout (GN-checkout reads it). It only says
// which day and time; the server checks it again when the order is placed.
import { cookies } from "next/headers";
import { DATE_RE } from "./slots";

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
export const SLOT_COOKIE_MAX_AGE = 24 * 3600;

export function slotCookieName(slug: string): string {
  return `kgosi_slot_${slug.replace(/[^a-z0-9-]/g, "")}`;
}

export interface SlotChoice {
  date: string;
  slotId: string;
}

/** "2026-12-19|demo_grocery_slot_14" to its parts, or null. */
export function parseSlotChoice(value: string | undefined | null): SlotChoice | null {
  if (!value || value.length > 60) return null;
  const [date, slotId, extra] = value.split("|");
  if (extra !== undefined || !date || !slotId || !DATE_RE.test(date) || !ID_RE.test(slotId)) return null;
  return { date, slotId };
}

export async function readSlotChoice(slug: string): Promise<SlotChoice | null> {
  return parseSlotChoice((await cookies()).get(slotCookieName(slug))?.value);
}

export async function saveSlotChoice(slug: string, choice: SlotChoice): Promise<void> {
  (await cookies()).set(slotCookieName(slug), `${choice.date}|${choice.slotId}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: `/${slug}`,
    maxAge: SLOT_COOKIE_MAX_AGE,
  });
}
