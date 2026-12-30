// Grocery delivery times on the server: a store's times, how many orders each
// already holds, and the check that a shopper's pick can still be booked
// (at checkout, and again when PayFast's notice arrives).
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  dayAllowed,
  deliveryDays,
  parseClosedDays,
  slotState,
  DATE_RE,
  type SlotRules,
  type SlotState,
  type SlotTime,
} from "./slots";

/** A waiting order holds its place this long, so two shoppers can't both pay
 *  for the last place; after that only paid orders count. */
export const HOLD_MS = 60 * 60_000;

export interface StoreSlots {
  rules: SlotRules;
  slots: SlotTime[];
}

/** The store's delivery times, or null when it offers none. */
export async function storeSlots(store: { id: string; slotCutoffMinute: number | null; slotClosedDays: string }): Promise<StoreSlots | null> {
  if (store.slotCutoffMinute === null) return null;
  const slots = await prisma.deliverySlot.findMany({
    where: { storeId: store.id },
    orderBy: [{ sortOrder: "asc" }, { startMinute: "asc" }],
    select: { id: true, startMinute: true, endMinute: true, capacity: true },
  });
  if (slots.length === 0) return null;
  return { rules: { cutoffMinute: store.slotCutoffMinute, closedDays: parseClosedDays(store.slotClosedDays) }, slots };
}

/** Orders holding each "date|slotId": paid ones, and waiting ones still on hold. */
export async function bookedCounts(
  storeId: string,
  dates: string[],
  now: Date,
  excludeOrderId?: string,
  db: Prisma.TransactionClient = prisma,
): Promise<Map<string, number>> {
  const rows = await db.storeOrder.groupBy({
    by: ["slotDate", "slotId"],
    where: {
      storeId,
      slotDate: { in: dates },
      ...(excludeOrderId ? { id: { not: excludeOrderId } } : {}),
      OR: [
        { status: { in: ["paid", "fulfilled"] } },
        { status: "pending_payment", createdAt: { gt: new Date(now.getTime() - HOLD_MS) } },
      ],
    },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [`${r.slotDate}|${r.slotId}`, r._count._all]));
}

export interface DayView {
  date: string;
  slots: Array<SlotTime & { state: SlotState }>;
}

/** Every day the shopper can pick, with each time's state. */
export async function slotDays(storeId: string, s: StoreSlots, now: Date): Promise<DayView[]> {
  const dates = deliveryDays(now, s.rules, s.slots);
  const booked = await bookedCounts(storeId, dates, now);
  return dates.map((date) => ({
    date,
    slots: s.slots.map((slot) => ({ ...slot, state: slotState(date, slot, booked.get(`${date}|${slot.id}`) ?? 0, now, s.rules) })),
  }));
}

/** The first time that can still be booked (GA-home's Next delivery card). */
export async function nextSlot(storeId: string, s: StoreSlots, now: Date): Promise<{ date: string; slot: SlotTime } | null> {
  for (const day of await slotDays(storeId, s, now)) {
    const open = day.slots.find((x) => x.state !== "full");
    if (open) return { date: day.date, slot: open };
  }
  return null;
}

export type SlotCheck = { ok: true; slot: SlotTime } | { ok: false; error: string };

export const SLOT_ERRORS = {
  missing: "Please choose a delivery time.",
  gone: "That delivery time is no longer available. Please choose another.",
} as const;

/** Whether `date` and `slotId` can still be booked now. */
export async function checkSlot(
  storeId: string,
  s: StoreSlots,
  date: unknown,
  slotId: unknown,
  now: Date,
  excludeOrderId?: string,
  db: Prisma.TransactionClient = prisma,
): Promise<SlotCheck> {
  if (typeof date !== "string" || typeof slotId !== "string" || !DATE_RE.test(date) || !slotId) return { ok: false, error: SLOT_ERRORS.missing };
  const slot = s.slots.find((x) => x.id === slotId);
  if (!slot) return { ok: false, error: SLOT_ERRORS.missing };
  if (!dayAllowed(date, now, s.rules, s.slots)) return { ok: false, error: SLOT_ERRORS.gone };
  const booked = (await bookedCounts(storeId, [date], now, excludeOrderId, db)).get(`${date}|${slot.id}`) ?? 0;
  if (slotState(date, slot, booked, now, s.rules) === "full") return { ok: false, error: SLOT_ERRORS.gone };
  return { ok: true, slot };
}

/** Inside a transaction: locks the store's delivery time row until it ends,
 *  so the count of its bookings and the new order's insert are one step and
 *  two checkouts can't both take its last place. */
export async function lockSlot(db: Prisma.TransactionClient, storeId: string, slotId: string): Promise<void> {
  await db.$queryRaw`SELECT "id" FROM "DeliverySlot" WHERE "id" = ${slotId} AND "storeId" = ${storeId} FOR UPDATE`;
}

/** When PayFast's notice arrives: the order's time still fits among the
 *  other paid orders. A paid order is never refused (the money is taken);
 *  a clash is only logged for the owner, as an undrawn state. */
export async function slotStillFits(order: { id: string; storeId: string; slotDate: string | null; slotId: string | null }): Promise<boolean> {
  if (!order.slotDate || !order.slotId) return true;
  const slot = await prisma.deliverySlot.findFirst({ where: { id: order.slotId, storeId: order.storeId }, select: { capacity: true } });
  if (!slot) return false;
  const paid = await prisma.storeOrder.count({
    where: { storeId: order.storeId, slotDate: order.slotDate, slotId: order.slotId, status: { in: ["paid", "fulfilled"] }, id: { not: order.id } },
  });
  return paid < slot.capacity;
}
