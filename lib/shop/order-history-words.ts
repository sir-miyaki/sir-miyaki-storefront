// The words and links of a signed-in shopper's orders: the account's orders
// list (GR-account on canvas 2, ST-account on the CRM redesign canvas) and a
// Grocery order's page (GN-order-detail, canvas 2). Pure and client-safe.
import { formatRand } from "@/lib/plans";
import { isGroceryKind } from "./grocery";
import { slotRange } from "./slots";

/** "1 item", "3 items": the drawings count an order's lines. */
export function itemsWord(lines: number): string {
  return `${lines} ${lines === 1 ? "item" : "items"}`;
}

export type OrderTag = { word: string; tone: "soft" | "live" };

/** The tag on an order row. Drawn: Paid (soft); Delivered (GR-account, an
 *  order with deliveredAt) and Shipped (ST-account, sentAt), both live. Not
 *  drawn, plain stand-ins: Delivered in a store other than Grocery, Sent for a
 *  Grocery order on its way, Not paid, and Cancelled. */
export function orderTag(
  status: string,
  kind: string | null | undefined,
  times: { sentAt?: Date | null; deliveredAt?: Date | null; collect?: boolean; readyAt?: Date | null; collectedAt?: Date | null } = {},
): OrderTag {
  // A cancelled order (OR-cancel) reads Cancelled whatever else it holds.
  if (status === "cancelled") return { word: "Cancelled", tone: "soft" };
  // Not drawn, plain stand-ins (step 11): a collect order the owner marked
  // ready, or collected, says so.
  if (times.collect && times.collectedAt) return { word: "Collected", tone: "live" };
  if (times.collect && times.readyAt && status === "paid") return { word: "Ready to collect", tone: "live" };
  if (status === "fulfilled" || times.sentAt) {
    if (times.deliveredAt) return { word: "Delivered", tone: "live" };
    return { word: isGroceryKind(kind) ? "Sent" : "Shipped", tone: "live" };
  }
  if (status === "paid") return { word: "Paid", tone: "soft" };
  return { word: "Not paid", tone: "soft" };
}

/** Where a row opens. A paid Grocery order: GN-order-detail. An order the
 *  store sent: its tracking page (GR-track, ST-track), as both drawings link
 *  it. Anything else, a paid order in another store included: the order's own
 *  page, as ST-account's View on a Paid row points to ST-order. */
export function orderHref(slug: string, order: { reference: string; status: string }, kind: string | null | undefined): string {
  if (order.status === "fulfilled") return trackPath(slug, order.reference);
  if (order.status === "paid" && isGroceryKind(kind)) return orderDetailPath(slug, order.reference);
  return `/${slug}/order/${order.reference}`;
}

/** GN-order-detail: /<store>/account/orders/<ref>. */
export const orderDetailPath = (slug: string, reference: string) => `/${slug}/account/orders/${reference}`;
/** GR-track, ST-track, BT-track, BK-track (feature/order-tracking). */
export const trackPath = (slug: string, reference: string) => `/${slug}/track/${reference}`;

/** "R234", or "Free" for no delivery fee (GN-order-detail). */
export function deliveryWord(cents: number): string {
  return cents > 0 ? formatRand(cents) : "Free";
}

const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });

/** A slot day ("2026-12-18", a South African date) as "18 Dec". */
export function slotDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? date : dayFmt.format(d);
}

/** "18 Dec, 08:00 to 10:00" (GN-order-detail's Delivery time). */
export function slotWhen(date: string, startMinute: number, endMinute: number): string {
  return `${slotDay(date)}, ${slotRange(startMinute, endMinute)}`;
}
