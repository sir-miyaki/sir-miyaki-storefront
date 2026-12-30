// Grocery delivery times (GN-slot, approved): the days a shopper can pick,
// each slot's label and whether it can still be booked. Pure and client-safe:
// the server (lib/shop/slots-data.ts) counts bookings and checks the choice
// again at checkout and when PayFast's notice arrives.

/** South Africa keeps UTC+2 all year. */
const SAST_MS = 2 * 3_600_000;
const DAY_MS = 86_400_000;
/** GN-slot draws three delivery days. */
export const SLOT_DAYS = 3;
/** "Few left" when this many or fewer places are left (as low stock: 3 or fewer). */
export const FEW_LEFT = 3;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface SlotTime {
  id: string;
  startMinute: number;
  endMinute: number;
  capacity: number;
}

export interface SlotRules {
  /** Same-day cut-off, minutes after midnight (660 = 11:00). */
  cutoffMinute: number;
  /** Weekday numbers with no deliveries (0 = Sunday). */
  closedDays: number[];
}

/** The South African date ("2026-12-19") and minute of the day of a moment. */
export function sastParts(now: Date): { date: string; minute: number; weekday: number } {
  const t = new Date(now.getTime() + SAST_MS);
  return {
    date: t.toISOString().slice(0, 10),
    minute: t.getUTCHours() * 60 + t.getUTCMinutes(),
    weekday: t.getUTCDay(),
  };
}

function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** "0" or "0,6" to weekday numbers. */
export function parseClosedDays(value: string): number[] {
  return value
    .split(",")
    .map((v) => Number(v.trim()))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6 && value.trim() !== "");
}

/** "08:00". */
export function clock(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** "14:00 to 16:00", as GN-slot draws a time. */
export function slotRange(startMinute: number, endMinute: number): string {
  return `${clock(startMinute)} to ${clock(endMinute)}`;
}

/** The next delivery days. Today counts only before the cut-off (and while
 *  one of its times is still ahead); closed weekdays are skipped. */
export function deliveryDays(now: Date, rules: SlotRules, slots: SlotTime[], count = SLOT_DAYS): string[] {
  const { date: today, minute } = sastParts(now);
  const days: string[] = [];
  const todayOpen = minute < rules.cutoffMinute && slots.some((s) => s.startMinute > minute);
  for (let i = 0; days.length < count && i < 14; i++) {
    const d = addDays(today, i);
    if (rules.closedDays.includes(weekdayOf(d))) continue;
    if (i === 0 && !todayOpen) continue;
    days.push(d);
  }
  return days;
}

/** The day tab's two lines: "Today" over "Sat 19 Dec", or "Monday" over "21 Dec". */
export function dayTab(date: string, now: Date): { name: string; date: string } {
  const d = new Date(`${date}T00:00:00Z`);
  const short = `${d.getUTCDate()} ${SHORT_MONTHS[d.getUTCMonth()]}`;
  if (date === sastParts(now).date) return { name: "Today", date: `${SHORT_DAYS[d.getUTCDay()]} ${short}` };
  return { name: WEEKDAYS[d.getUTCDay()], date: short };
}

/** "Today" or "Monday 21 Dec": the day as the summary card names it. */
export function dayName(date: string, now: Date): string {
  const tab = dayTab(date, now);
  return tab.name === "Today" ? "Today" : `${tab.name} ${tab.date}`;
}

/** "Today, 14:00 to 16:00". */
export function slotLine(date: string, startMinute: number, endMinute: number, now: Date): string {
  return `${dayName(date, now)}, ${slotRange(startMinute, endMinute)}`;
}

/** GN-order's "today between 14:00 and 16:00" / "on Monday 21 Dec between ...". */
export function arrivesLine(date: string, startMinute: number, endMinute: number, now: Date): string {
  const day = dayName(date, now);
  return `${day === "Today" ? "today" : `on ${day}`} between ${clock(startMinute)} and ${clock(endMinute)}`;
}

/** GN-slot's line under the times: "We don’t deliver on Sundays. Order by 11:00 for a same-day time." */
export function slotNote(rules: SlotRules): string {
  const closed = [...rules.closedDays].sort((a, b) => a - b).map((d) => `${WEEKDAYS[d]}s`);
  const order = `Order by ${clock(rules.cutoffMinute)} for a same-day time.`;
  if (closed.length === 0) return order;
  const list = closed.length === 1 ? closed[0] : `${closed.slice(0, -1).join(", ")} or ${closed[closed.length - 1]}`;
  return `We don’t deliver on ${list}. ${order}`;
}

export type SlotState = "open" | "few" | "full";

/** Whether one time on one day can be picked: full when booked out, or when
 *  it is today and the cut-off or the time itself has passed. */
export function slotState(date: string, slot: SlotTime, booked: number, now: Date, rules: SlotRules): SlotState {
  const { date: today, minute } = sastParts(now);
  if (date === today && (minute >= rules.cutoffMinute || slot.startMinute <= minute)) return "full";
  const left = slot.capacity - booked;
  if (left <= 0) return "full";
  return left <= FEW_LEFT ? "few" : "open";
}

/** Whether a picked day is one the shopper may pick now. */
export function dayAllowed(date: string, now: Date, rules: SlotRules, slots: SlotTime[]): boolean {
  return DATE_RE.test(date) && deliveryDays(now, rules, slots).includes(date);
}
