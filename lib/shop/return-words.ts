// The words of returns (step 12, second canvas): the shopper's GR-returns,
// GR-return-new and GR-return-sent; the owner's OR-returns to OR-declined;
// and the five return emails. Pure and client-safe.
//
// Drawn words are used exactly. Where a drawing names one thing ("the hat",
// "Hat back in stock") the words come from the returned item's own name
// ("the bucket hat", "Bucket hat back in stock"); with more than one item
// they read "the items" (undrawn, a plain stand-in).
import { formatRand } from "@/lib/plans";

/** GR-return-new's "What happened?". Drawn: "Arrived damaged" (GR-return-new,
 *  EM-return-copy) and "Wrong item or colour" (OR-return, EM-owner-return),
 *  whose short tag on OR-returns is "Wrong colour"; "Too small" is drawn as a
 *  tag only. The rest of the list is undrawn (plain stand-ins). */
export const RETURN_REASONS = [
  ["damaged", "Arrived damaged", "Arrived damaged"],
  ["wrong", "Wrong item or colour", "Wrong colour"],
  ["missing", "Something is missing", "Something missing"],
  ["small", "Too small", "Too small"],
  ["big", "Too big", "Too big"],
  ["other", "Something else", "Something else"],
] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number][0];

export function cleanReturnReason(value: unknown): ReturnReason | null {
  return RETURN_REASONS.some(([code]) => code === value) ? (value as ReturnReason) : null;
}

/** "Wrong item or colour", as picked. */
export function reasonLabel(code: string): string {
  return RETURN_REASONS.find(([c]) => c === code)?.[1] ?? "Something else";
}

/** OR-returns' tag: "Wrong colour". */
export function reasonTag(code: string): string {
  return RETURN_REASONS.find(([c]) => c === code)?.[2] ?? "Something else";
}

/** OR-decline's three answers, as drawn; the store's own returns time in the first. */
export function declineReasons(days: number): ReadonlyArray<readonly [DeclineReason, string]> {
  return [
    ["late", `It’s past your ${days}-day returns time`],
    ["used", "The item has been worn or used"],
    ["other", "Something else"],
  ];
}
export type DeclineReason = "late" | "used" | "other";
export function cleanDeclineReason(value: unknown): DeclineReason | null {
  return value === "late" || value === "used" || value === "other" ? value : null;
}

/** Caps on what people type. */
export const RETURN_MESSAGE_MAX = 1000;
export const DECLINE_MESSAGE_MAX = 500;
export const REFUND_NOTE_MAX = 500;
/** The most order lines one request may hold (an order's own cap is far lower). */
export const RETURN_LINES_MAX = 50;

export interface ReturnLineFacts {
  name: string;
  size: string;
  qty: number;
  unitCents: number;
}

/** "Bucket hat" or "Heavyweight tee, L". */
export const lineName = (l: { name: string; size: string }) => (l.size ? `${l.name}, ${l.size}` : l.name);

/** "Bucket hat × 1" (OR-returns, OR-return, EM rows). */
export const lineLabel = (l: ReturnLineFacts) => `${lineName(l)} × ${l.qty}`;

/** GR-return-new's "Free-range eggs, 18 · Qty 1 · R89". */
export const formLineLabel = (l: ReturnLineFacts) => `${lineName(l)} · Qty ${l.qty} · ${formatRand(l.unitCents * l.qty)}`;

/** The lines' total, in cents. */
export const linesCents = (lines: ReturnLineFacts[]) => lines.reduce((n, l) => n + l.unitCents * Math.max(0, l.qty), 0);

/** How many things (each line's quantity, added up). */
export const thingCount = (lines: Array<{ qty: number }>) => lines.reduce((n, l) => n + Math.max(0, l.qty), 0);

/** "1 item", "3 items" (OR-return's heading, GR-returns' row). */
export const itemsWord = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;

const lowerFirst = (s: string) => (s ? s[0].toLocaleLowerCase("en-ZA") + s.slice(1) : s);
const upperFirst = (s: string) => (s ? s[0].toLocaleUpperCase("en-ZA") + s.slice(1) : s);

/** "the bucket hat" (one line), or "the items". */
export function theThing(lines: Array<{ name: string }>): string {
  return lines.length === 1 ? `the ${lowerFirst(lines[0].name.trim())}` : "the items";
}

/** "Bucket hat" (one line), or "Items" (OR-refunded's "… back in stock", OR-refund's "… received"). */
export function thingTitle(lines: Array<{ name: string }>): string {
  return lines.length === 1 ? upperFirst(lines[0].name.trim()) : "Items";
}

/** OR-refund's restock box: "Put the bucket hat back in stock (Bucket hat,
 *  black: 3 left, will be 4)"; more than one line (undrawn): no counts. */
export function restockLine(lines: Array<ReturnLineFacts & { left: number | null }>): string {
  if (lines.length !== 1) return "Put the items back in stock";
  const l = lines[0];
  const thing = theThing(lines);
  if (l.left === null) return `Put ${thing} back in stock`;
  return `Put ${thing} back in stock (${lineName(l)}: ${l.left} left, will be ${l.left + l.qty})`;
}

const SAST_MS = 2 * 3_600_000;
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const sast = (d: Date) => new Date(d.getTime() + SAST_MS);
const two = (n: number) => String(n).padStart(2, "0");

/** "19 Dec" (OR-returns' Asked, OR-refund's "received 21 Dec"). */
export function shortDay(d: Date): string {
  const t = sast(d);
  return `${t.getUTCDate()} ${SHORT_MONTHS[t.getUTCMonth()]}`;
}

/** "19 Dec, 10:14" (OR-return's Asked, OR-refunded's steps). */
export function dayTime(d: Date): string {
  const t = sast(d);
  return `${shortDay(d)}, ${two(t.getUTCHours())}:${two(t.getUTCMinutes())}`;
}

/** "04 Dec 2026" (GR-returns' "Asked 04 Dec 2026"). */
export function paddedDay(d: Date): string {
  const t = sast(d);
  return `${two(t.getUTCDate())} ${SHORT_MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()}`;
}

/** "21 December" (EM-refunded). */
export function longDay(d: Date): string {
  const t = sast(d);
  return `${t.getUTCDate()} ${LONG_MONTHS[t.getUTCMonth()]}`;
}

/** The shopper's tag on GR-returns and GR-return-sent. Drawn: Refunded
 *  (live) and "Waiting for the store" (soft). Undrawn stand-ins: Approved
 *  (waiting for the item or the refund) and Declined. */
export function shopperTag(status: string): { word: string; tone: "soft" | "live" } {
  if (status === "refunded") return { word: "Refunded", tone: "live" };
  if (status === "declined") return { word: "Declined", tone: "soft" };
  if (status === "approved" || status === "refunding" || status === "sent") return { word: "Approved", tone: "live" };
  return { word: "Waiting for the store", tone: "soft" };
}

/** Which OR-returns tab a request is on: still the owner's to finish, or done. */
export const isDone = (status: string) => status === "refunded" || status === "declined";

/** OR-refund-failed's first line, by the payment company's name and its
 *  short answer code. "too_old" is drawn; any other code (today always
 *  "not_available") is a plain stand-in with the drawn first sentence. */
export function failedLine(provider: string, code: string | null): string {
  const first = `${provider} didn’t accept the refund, so no money has moved.`;
  return code === "too_old" ? `${first} ${provider} said the payment is too old to refund from here.` : first;
}
