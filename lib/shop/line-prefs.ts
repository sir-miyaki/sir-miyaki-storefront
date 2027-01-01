// What a shopper picked on PT-product for a bag line (step 16, approved): "If
// this size sells out" (send the same food in another size, or leave it out)
// and "Remind me to reorder". The browser keeps them beside the bag, by line;
// the bag shows them (PT-bag) and checkout sends them with the order, where
// the server reads them again and keeps them only for a product that asks.
// Nothing here moves money: a reminder is an email, never a charge. Pure and
// client-safe.
import { MAX_LINES, lineKey } from "./cart";

export type IfSoldOut = "swap" | "leave";

export interface LinePref {
  ifSoldOut: IfSoldOut;
  remind: boolean;
  /** PH-product: the phone the line is for ("Demo phone A2"). */
  phone?: string;
}

const PHONE_RE = /^[\p{L}\p{N} +.-]{1,40}$/u;

/** A line's picks by its key (lineKey: product id and size). */
export type LinePrefs = Record<string, LinePref>;

/** The first choices PT-product draws: another size, and the reminder on. */
export const DEFAULT_PREF: LinePref = { ifSoldOut: "swap", remind: true };

export const prefsKey = (slug: string) => `kgosi-line-prefs:${slug}`;

/** The longest key a line may have: an id of 40 and a size of 37. */
const MAX_KEY = 80;

/** Only well-formed picks, at most one per bag line. */
export function sanitizePrefs(raw: unknown): LinePrefs {
  const out: LinePrefs = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_LINES) break;
    if (key.length > MAX_KEY || !key.includes("|") || !value || typeof value !== "object") continue;
    const { ifSoldOut, remind, phone } = value as { ifSoldOut?: unknown; remind?: unknown; phone?: unknown };
    if ((ifSoldOut !== "swap" && ifSoldOut !== "leave") || typeof remind !== "boolean") continue;
    out[key] = typeof phone === "string" && PHONE_RE.test(phone) ? { ifSoldOut, remind, phone } : { ifSoldOut, remind };
  }
  return out;
}

export function readPrefs(slug: string): LinePrefs {
  if (typeof window === "undefined") return {};
  try {
    return sanitizePrefs(JSON.parse(window.localStorage.getItem(prefsKey(slug)) ?? "{}"));
  } catch {
    return {};
  }
}

/** Keeps one line's picks. */
export function writePref(slug: string, productId: string, size: string, pref: LinePref): void {
  if (typeof window === "undefined") return;
  const next = { ...readPrefs(slug), [lineKey(productId, size)]: pref };
  try {
    window.localStorage.setItem(prefsKey(slug), JSON.stringify(sanitizePrefs(next)));
  } catch {
    // Storage full or off: the line keeps the first choices.
  }
}

/** PT-product's line under "Remind me to reorder". */
export function remindLine(weeks: number): string {
  return `We email you in about ${weeksWords(weeks)}, when the bag should be nearly empty. Nothing is charged by itself.`;
}

/** "4 weeks", "1 week". */
export function weeksWords(weeks: number): string {
  return `${weeks} ${weeks === 1 ? "week" : "weeks"}`;
}

/** PT-bag's lines under a line's name. A "leave it out" pick has no drawn
 *  words: the product page's own words stand in. */
export function prefLines(pref: LinePref, size: string, remindWeeks: number | null, asksSellOut: boolean): string[] {
  const out: string[] = [];
  if (asksSellOut && size) {
    out.push(
      pref.ifSoldOut === "swap"
        ? `If ${size} sells out: the same food in another size. We ask first if the price changes.`
        : `If ${size} sells out: leave it out. You are not charged for it.`,
    );
  }
  if (remindWeeks && pref.remind) out.push(`Reorder reminder on: we email you in about ${weeksWords(remindWeeks)}.`);
  return out;
}
