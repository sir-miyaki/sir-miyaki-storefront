// The Support page's words, limits and plain helpers (CP-inbox). Pure: no
// server code, so the page's pieces and the tests share it.
import { z } from "zod";

/** The first word of a name, else the fallback. */
function firstWord(name: string | null | undefined, fallback: string): string {
  return (name ?? "").trim().split(/\s+/)[0] || fallback;
}

/** The longest reply a staff member can send. */
export const MAX_REPLY = 4000;
/** The longest search the Support page's box takes. */
export const MAX_SUPPORT_SEARCH = 100;
/** The most questions one page lists. */
export const SUPPORT_PAGE_SIZE = 50;

export type SupportShow = "all" | "open" | "answered";

export interface SupportParams {
  show: SupportShow;
  q: string;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function parseSupportParams(raw: Record<string, string | string[] | undefined>): SupportParams {
  const show = first(raw.show);
  const q = (first(raw.q) ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, MAX_SUPPORT_SEARCH);
  return { show: show === "open" || show === "answered" ? show : "all", q };
}

export const questionIdSchema = z.string().regex(/^[a-z0-9]{10,40}$/);

/** "Amahle", or "Owner of Corner Books" when the owner gave no name. */
export function askerLabel(name: string | null | undefined, storeName: string): string {
  return firstWord(name, `Owner of ${storeName}`);
}

export interface QuestionRow {
  id: string;
  subject: string;
  storeId: string;
  storeName: string;
  status: "open" | "answered";
  createdAt: Date;
  replies: number;
}

export interface SupportList {
  rows: QuestionRow[];
  counts: { all: number; open: number; answered: number };
}

export interface ThreadMessage {
  id: string;
  /** "asker" for the owner's question, "staff" for a Kgosi reply. */
  from: "asker" | "staff";
  name: string;
  /** "Kgosi demo: Streetwear" under the owner, "Kgosi admin" under staff. */
  where: string;
  body: string;
  at: Date;
}

export interface QuestionThread {
  id: string;
  subject: string;
  storeId: string;
  storeName: string;
  status: "open" | "answered";
  createdAt: Date;
  askerName: string;
  messages: ThreadMessage[];
}

/** Line breaks kept, other control characters out. */
export function cleanReply(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim() : "";
}


/** "16 Dec, 14:02" in South African time (CP-inbox). */
export function supportWhen(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Johannesburg" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")} ${get("month")}, ${get("hour")}:${get("minute")}`;
}

/** The time beside a reply: "just now" for the first minute (CP-inbox-sent). */
export function replyWhen(d: Date, now: Date = new Date()): string {
  return now.getTime() - d.getTime() < 60_000 ? "just now" : supportWhen(d);
}

/** The words under the reply box when it can't be sent. */
export const REPLY_ERRORS = {
  empty: "Write your reply first.",
  long: "Make this shorter.",
  limit: "Too many tries. Wait a minute, then try again.",
} as const;
