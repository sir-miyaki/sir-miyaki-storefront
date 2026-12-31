// The audit log's words, choices and plain helpers (CA-audit-full). Pure: no
// server code, so the page's pieces and the tests share it.
import { AUDIT_ACTIONS, type AuditAction, type AuditCategory } from "@/lib/crm/audit";
import { staffRoleLabel } from "@/lib/crm/frame";
import { deviceFrom } from "@/lib/dashboard/security-text";

/** The chips, in the drawn order, and the category each one shows. */
export const AUDIT_CHIPS = [
  { key: "all", label: "All" },
  { key: "money", label: "Money" },
  { key: "access", label: "Access" },
  { key: "store", label: "Store changes" },
  { key: "signin", label: "Sign-ins" },
  { key: "plan_price", label: "Plan prices" },
] as const;
export type AuditChip = (typeof AUDIT_CHIPS)[number]["key"];

/** The Date choices. CA-audit-full draws "Last 7 days"; the others are
 *  plain stand-ins until a design draws the list. */
export const AUDIT_RANGES = [
  { key: "7", label: "Last 7 days", days: 7, words: "in the last 7 days" },
  { key: "30", label: "Last 30 days", days: 30, words: "in the last 30 days" },
  { key: "all", label: "All time", days: null, words: "so far" },
] as const;
export type AuditRange = (typeof AUDIT_RANGES)[number]["key"];

export const AUDIT_PAGE_SIZE = 25;
export const MAX_AUDIT_SEARCH = 100;
/** The most pages one view shows (500 entries). */
export const MAX_AUDIT_PAGES = 20;

export interface AuditParams {
  chip: AuditChip;
  range: AuditRange;
  /** A staff member's id, or "" for Everyone. */
  person: string;
  q: string;
  /** How many pages are shown: each "Show older entries" adds one. */
  pages: number;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function parseAuditParams(raw: Record<string, string | string[] | undefined>): AuditParams {
  const chip = AUDIT_CHIPS.find((c) => c.key === first(raw.type))?.key ?? "all";
  const range = AUDIT_RANGES.find((r) => r.key === first(raw.range))?.key ?? "7";
  const person = /^[A-Za-z0-9_-]{1,100}$/.test(first(raw.person) ?? "") ? (first(raw.person) as string) : "";
  const q = (first(raw.q) ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, MAX_AUDIT_SEARCH);
  const n = Number(first(raw.pages));
  return { chip, range, person, q, pages: Number.isInteger(n) && n > 1 ? Math.min(n, MAX_AUDIT_PAGES) : 1 };
}

/** The address of the log with these choices; `change` overrides some. */
export function auditHref(p: AuditParams, change: Partial<AuditParams> = {}): string {
  const all = { ...p, ...change };
  const qs = new URLSearchParams();
  if (all.q) qs.set("q", all.q);
  if (all.person) qs.set("person", all.person);
  if (all.range !== "7") qs.set("range", all.range);
  if (all.chip !== "all") qs.set("type", all.chip);
  if (all.pages > 1) qs.set("pages", String(all.pages));
  const s = qs.toString();
  return s ? `/crm/audit?${s}` : "/crm/audit";
}

/** "17 Dec 2026, 10:20" in South African time. */
export function auditWhen(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Africa/Johannesburg",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")} ${get("month")} ${get("year")}, ${get("hour")}:${get("minute")}`;
}

/** "AL-1712-0042": the day and month it was made, then its number. */
export function entryRef(number: number, at: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", timeZone: "Africa/Johannesburg" }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `AL-${get("day")}${get("month")}-${String(number).padStart(4, "0")}`;
}

/** "Phone, Safari", from the browser's own description of itself. */
export function auditDevice(userAgent: string): string {
  if (!userAgent) return "Unknown device";
  const d = deviceFrom(userAgent);
  const kind = d.icon === "smartphone" ? "Phone" : d.icon === "tablet" ? "Tablet" : "Laptop";
  const browser = d.label.split(" on ")[0];
  return browser === "A browser" ? kind : `${kind}, ${browser}`;
}

/** "IP 102.65.••.••". The area isn't known: Kgosi looks no address up. */
export function auditArea(ipMasked: string): string {
  return ipMasked ? `IP ${ipMasked}` : "Address unknown";
}

export interface AuditRow {
  id: string;
  ref: string;
  number: number;
  when: string;
  who: string;
  role: string;
  action: string;
  category: AuditCategory;
  item: string;
  before: string;
  after: string;
  note: string;
  device: string;
  area: string;
}

export interface AuditPage {
  rows: AuditRow[];
  /** All entries that match, across pages. */
  total: number;
  /** True when older entries are left to show. */
  older: boolean;
  /** The staff members who have entries, for the Person list. */
  people: { id: string; name: string }[];
}

export function toRow(e: {
  id: string;
  number: number;
  createdAt: Date;
  actorName: string;
  actorRole: string;
  action: string;
  category: string;
  item: string;
  before: string;
  after: string;
  note: string;
  userAgent: string;
  ipMasked: string;
}): AuditRow {
  const known = AUDIT_ACTIONS[e.action as AuditAction];
  return {
    id: e.id,
    number: e.number,
    ref: entryRef(e.number, e.createdAt),
    when: auditWhen(e.createdAt),
    who: e.actorName,
    role: staffRoleLabel(e.actorRole),
    action: known ? known.label : e.action,
    category: e.category as AuditCategory,
    item: e.item,
    before: e.before,
    after: e.after,
    note: e.note,
    device: auditDevice(e.userAgent),
    area: auditArea(e.ipMasked),
  };
}

/** "7 entries in the last 7 days." and the drawn lines after it. */
export function countLine(total: number, range: AuditRange): string {
  const words = AUDIT_RANGES.find((r) => r.key === range)?.words ?? "";
  return `${total} ${total === 1 ? "entry" : "entries"} ${words}. Nobody can edit or delete an entry. Tap one to see all of it.`;
}

/** The nothing-found heading: drawn for Plan prices, the same shape for the rest. */
export function emptyTitle(chip: AuditChip, range: AuditRange): string {
  const words = AUDIT_RANGES.find((r) => r.key === range)?.words ?? "";
  const what = { all: "entries", money: "money changes", access: "access changes", store: "store changes", signin: "sign-ins", plan_price: "plan price changes" }[chip];
  return `No ${what} ${words}`;
}
