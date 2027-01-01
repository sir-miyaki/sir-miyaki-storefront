// What a shopper's track page shows (step 10: GR-track, ST-track, BT-track,
// BK-track, phone and computer). Pure: the page loads the order and the store
// and this turns them into the heading, the four steps, the items and where
// the order goes. Every word here is the drawings' own, except the stand-ins
// listed with OWN_DELIVERY and in trackView.
//
// The drawn states:
// - GR-track, Delivered: the store's own driver (Out for delivery), then delivered.
// - ST-track and BT-track, On its way: sent with a courier and a tracking
//   number, Delivered still to come ("Expected by ...").
// - BK-track, Collected: a bakery order collected from the store. Collection
//   is marked by step 11 (OC-ready, OC-collected); until then a collect
//   order shows Paid and the steps still to come.
import { formatRand } from "@/lib/plans";

/** The courier choice that means the store's own driver: its step reads "Out
 *  for delivery" and it needs no tracking number (GR-track). */
export const OWN_DELIVERY = "Own delivery";

const SA = "Africa/Johannesburg";
const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: SA, ...opts });
const dayMonth = fmt({ day: "2-digit", month: "short" });
const dayMonthYear = fmt({ day: "2-digit", month: "short", year: "numeric" });
const longDay = fmt({ day: "numeric", month: "long" });
const time = fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const weekdayShort = fmt({ weekday: "short" });
const weekdayLong = fmt({ weekday: "long" });

/** "02 Dec, 09:12" (a step's time). */
export function stepTime(d: Date): string {
  return `${dayMonth.format(d)}, ${time.format(d)}`;
}
/** "Sat 05 Dec, 08:00": BK-track draws the weekday on the two collect steps. */
export function collectStepTime(d: Date): string {
  return `${weekdayShort.format(d)} ${stepTime(d)}`;
}
/** "02 Dec 2026" (the kicker's date). */
export function kickDate(d: Date): string {
  return dayMonthYear.format(d);
}
/** "3 December". */
export function longDate(d: Date): string {
  return longDay.format(d);
}
/** "15:20". */
export function clockTime(d: Date): string {
  return time.format(d);
}
/** "Fri 05 Dec" (ST-track's Expected by). */
export function shortWeekday(d: Date): string {
  return `${weekdayShort.format(d)} ${dayMonth.format(d)}`;
}
/** "Friday 5 December" (EM-shipped's should reach you by). */
export function longWeekday(d: Date): string {
  return `${weekdayLong.format(d)} ${longDay.format(d)}`;
}

/** The store's own delivery time (Settings > Delivery, "2 to 4 working
 *  days") read as its longest number of working days; null when it says
 *  something else, and then no date is promised. */
export function workingDays(deliveryTime: string): number | null {
  const m = /(\d{1,2})\s*(?:(?:to|-|–)\s*(\d{1,2})\s*)?working days?/i.exec(deliveryTime);
  if (!m) return null;
  const days = Number(m[2] ?? m[1]);
  return days >= 1 && days <= 30 ? days : null;
}

/** The day a parcel sent on `sent` should arrive by: that many working days
 *  on, skipping Saturdays and Sundays (South African days). */
export function expectedBy(sent: Date, deliveryTime: string): Date | null {
  const days = workingDays(deliveryTime);
  if (days === null) return null;
  const d = new Date(sent.getTime());
  let left = days;
  while (left > 0) {
    d.setTime(d.getTime() + 86_400_000);
    const wd = weekdayShort.format(d);
    if (wd !== "Sat" && wd !== "Sun") left--;
  }
  return d;
}

/** Whether a store's kind is a bakery's, whose second step reads "Being made" (BK-track). */
export function isBakeryKind(kind: string): boolean {
  return kind === "Bakery and food" || kind === "Food";
}

export interface TrackOrder {
  reference: string;
  createdAt: Date;
  paidAt: Date | null;
  collect: boolean;
  sentAt: Date | null;
  courier: string | null;
  trackingNumber: string | null;
  deliveredAt: Date | null;
  name: string;
  address: string;
  lines: { name: string; size: string; qty: number; unitCents: number }[];
}

export interface TrackStore {
  kind: string;
  deliveryTime: string;
  collectionWhen: string;
}

export interface TrackStep {
  label: string;
  /** "done", the first step still to come ("next"), or a later one. */
  state: "done" | "next" | "later";
  /** The small grey line under the label; empty for none. */
  when: string;
  tracking?: string;
}

export interface TrackView {
  kicker: string;
  heading: string;
  body: string;
  steps: TrackStep[];
  items: { label: string; amount: string }[];
  /** "Delivery to" or "Collection", and its one line. */
  where: { label: string; text: string };
}

function oneLine(address: string): string {
  return address
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .join(", ");
}

/** A courier named in the steps and the body, "The Courier Guy". */
function courierName(order: TrackOrder): string | null {
  const c = order.courier?.trim();
  return c && c !== OWN_DELIVERY ? c : null;
}

export function trackView(order: TrackOrder, store: TrackStore): TrackView {
  const courier = courierName(order);
  const sent = order.sentAt;
  const delivered = sent ? order.deliveredAt : null;
  const expected = sent && !delivered && !order.collect ? expectedBy(sent, store.deliveryTime) : null;

  const second = isBakeryKind(store.kind) ? "Being made" : "Packed";
  const third = order.collect ? "Ready to collect" : courier ? `Sent with ${courier}` : "Out for delivery";
  const fourth = order.collect ? "Collected" : "Delivered";
  const tracking = courier && order.trackingNumber ? order.trackingNumber : undefined;

  const raw: (Omit<TrackStep, "state"> & { done: boolean })[] = [
    { label: "Paid", done: Boolean(order.paidAt), when: order.paidAt ? stepTime(order.paidAt) : "" },
    // Not drawn as its own owner step: an order counts as packed once it is
    // sent, and the time isn't known, so no time line (listed in the report).
    { label: second, done: Boolean(sent), when: "" },
    { label: third, done: Boolean(sent), when: sent ? `${order.collect ? collectStepTime(sent) : stepTime(sent)}${tracking ? " · Tracking number " : ""}` : "", tracking },
    { label: fourth, done: Boolean(delivered), when: delivered ? (order.collect ? collectStepTime(delivered) : stepTime(delivered)) : expected ? `Expected by ${shortWeekday(expected)}` : "" },
  ];
  let nextGiven = false;
  const steps: TrackStep[] = raw.map((s) => {
    const { done, ...rest } = s;
    if (done) return { ...rest, state: "done" };
    const state = nextGiven ? "later" : "next";
    nextGiven = true;
    return { ...rest, state };
  });

  let heading: string;
  let body: string;
  if (delivered && order.collect) {
    heading = "Collected";
    body = `You collected this order on ${longWeekday(delivered)}. Thank you.`;
  } else if (delivered) {
    heading = "Delivered";
    body = `The store delivered this order on ${longDate(delivered)} at ${clockTime(delivered)}. Thank you.`;
  } else if (sent && !order.collect) {
    heading = "On its way";
    body = tracking
      ? `The store sent your order on ${longDate(sent)}. Use the tracking number on ${courier}'s site to see where it is.`
      : // Not drawn: sent by the store's own driver, not yet delivered.
        `The store sent your order on ${longDate(sent)}.`;
  } else if (sent && order.collect) {
    // Not drawn: marked ready, not collected yet (plain stand-in, listed).
    heading = "Ready to collect";
    body = "Your order is ready. Collect it from the store.";
  } else {
    // Not drawn: paid, not sent yet (or a collect order before step 11).
    heading = "Paid";
    body = "The store has your order. This page shows each step as it happens.";
  }

  return {
    kicker: `Order ${order.reference} · ${kickDate(order.createdAt)}`,
    heading,
    body,
    steps,
    items: order.lines.map((l) => ({ label: `${l.name}${l.size ? `, ${l.size}` : ""} × ${l.qty}`, amount: formatRand(l.unitCents * l.qty) })),
    where: order.collect
      ? { label: "Collection", text: store.collectionWhen.trim() ? `Collect from the store · ${store.collectionWhen.trim()}` : "Collect from the store" }
      : { label: "Delivery to", text: [order.name.trim(), oneLine(order.address)].filter(Boolean).join(" · ") },
  };
}
