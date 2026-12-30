// Reading the Kgosi CRM audit log (CA-audit-full and its loading, opened,
// nothing-found and older-entries-didn't-load states). Only reads: entries
// are written by recordAudit() (lib/crm/audit.ts) and never changed.
import { prisma } from "@/lib/db";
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

export interface AuditParams {
  chip: AuditChip;
  range: AuditRange;
  /** A staff member's id, or "" for Everyone. */
  person: string;
  q: string;
  /** Show entries older than this number (Show older entries). */
  before: number | null;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function parseAuditParams(raw: Record<string, string | string[] | undefined>): AuditParams {
  const chip = AUDIT_CHIPS.find((c) => c.key === first(raw.type))?.key ?? "all";
  const range = AUDIT_RANGES.find((r) => r.key === first(raw.range))?.key ?? "7";
  const person = /^[A-Za-z0-9_-]{1,100}$/.test(first(raw.person) ?? "") ? (first(raw.person) as string) : "";
  const q = (first(raw.q) ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, MAX_AUDIT_SEARCH);
  const b = Number(first(raw.before));
  return { chip, range, person, q, before: Number.isInteger(b) && b > 0 && b < 2_147_483_647 ? b : null };
}

/** The address of the log with these choices; `change` overrides some. */
export function auditHref(p: AuditParams, change: Partial<AuditParams> = {}): string {
  const all = { ...p, ...change };
  const qs = new URLSearchParams();
  if (all.q) qs.set("q", all.q);
  if (all.person) qs.set("person", all.person);
  if (all.range !== "7") qs.set("range", all.range);
  if (all.chip !== "all") qs.set("type", all.chip);
  if (all.before) qs.set("before", String(all.before));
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
  /** The number to pass as `before` for the next page, if there is one. */
  older: number | null;
  /** The staff members who have entries, for the Person list. */
  people: { id: string; name: string }[];
}

function whereFor(p: AuditParams, now: Date) {
  const days = AUDIT_RANGES.find((r) => r.key === p.range)?.days ?? null;
  const has = { contains: p.q, mode: "insensitive" as const };
  // Words match an action by its shown name too ("gave credit").
  const actions = p.q
    ? (Object.entries(AUDIT_ACTIONS) as [AuditAction, { label: string }][]).filter(([, a]) => a.label.toLowerCase().includes(p.q.toLowerCase())).map(([k]) => k)
    : [];
  return {
    ...(p.chip === "all" ? {} : { category: p.chip }),
    ...(p.person ? { actorId: p.person } : {}),
    ...(days ? { createdAt: { gte: new Date(now.getTime() - days * 86_400_000) } } : {}),
    ...(p.q ? { OR: [{ item: has }, { actorName: has }, { before: has }, { after: has }, { note: has }, ...(actions.length ? [{ action: { in: actions } }] : [])] } : {}),
  };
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

export async function listAudit(p: AuditParams, now: Date = new Date()): Promise<AuditPage> {
  const where = whereFor(p, now);
  const [rows, total, people] = await Promise.all([
    prisma.crmAuditEntry.findMany({
      where: { ...where, ...(p.before ? { number: { lt: p.before } } : {}) },
      orderBy: { number: "desc" },
      take: AUDIT_PAGE_SIZE + 1,
    }),
    prisma.crmAuditEntry.count({ where }),
    prisma.crmAuditEntry.findMany({ distinct: ["actorId"], select: { actorId: true, actorName: true }, orderBy: { actorId: "asc" }, take: 100 }),
  ]);
  const shown = rows.slice(0, AUDIT_PAGE_SIZE);
  return {
    rows: shown.map(toRow),
    total,
    older: rows.length > AUDIT_PAGE_SIZE ? shown[shown.length - 1].number : null,
    people: people.map((x) => ({ id: x.actorId, name: x.actorName })),
  };
}

export async function getAuditEntry(id: string): Promise<AuditRow | null> {
  if (!/^[a-z0-9]{10,40}$/.test(id)) return null;
  const e = await prisma.crmAuditEntry.findUnique({ where: { id } });
  return e ? toRow(e) : null;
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
