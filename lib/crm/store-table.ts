// The Kgosi CRM store list (Stores): every store with its plan, health, paid
// orders over 8 weeks, monthly amount and last paid order, filtered by the
// health chips and the plan. Callers must have passed requireAdmin().
import { prisma } from "@/lib/db";
import { getPlan, isPlanId, PLANS } from "@/lib/plans";
import { curve } from "@/lib/dashboard/figures";
import { monthlyCents } from "@/lib/crm/profile";
import type { StoreWithHealth } from "@/lib/crm/health-all";
import { isStoreTag, type StoreTagId } from "@/lib/crm/tags";

const DAY = 86_400_000;
const WEEK = 7 * DAY;
export const STORES_PER_PAGE = 25;

export const HEALTH_CHIPS = [
  { id: "all", label: "All" },
  { id: "healthy", label: "Healthy" },
  { id: "attention", label: "Needs attention" },
  { id: "risk", label: "At risk" },
  { id: "trial", label: "Trial" },
  { id: "hold", label: "On hold" },
] as const;
export type HealthChip = (typeof HEALTH_CHIPS)[number]["id"];

export interface StoreTableParams {
  show: HealthChip;
  plan: string;
  /** The Tag picker: "" is Any tag. */
  tag: StoreTagId | "";
  page: number;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseStoreTable(raw: Record<string, string | string[] | undefined>): StoreTableParams {
  const show = first(raw.show);
  const plan = first(raw.plan);
  const page = Number(first(raw.page));
  const tag = first(raw.tag);
  return {
    show: (HEALTH_CHIPS.some((c) => c.id === show) ? show : "all") as HealthChip,
    plan: isPlanId(plan) ? plan : "",
    tag: isStoreTag(tag) ? tag : "",
    page: Number.isSafeInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
  };
}

export function storeTableHref(p: StoreTableParams, over: Partial<StoreTableParams> = {}): string {
  const n = { ...p, ...over };
  const q = new URLSearchParams();
  if (n.show !== "all") q.set("show", n.show);
  if (n.plan) q.set("plan", n.plan);
  if (n.tag) q.set("tag", n.tag);
  if (n.page > 1) q.set("page", String(n.page));
  const s = q.toString();
  return s ? `/crm/stores?${s}` : "/crm/stores";
}

export const isTrial = (s: StoreWithHealth) => s.store.subscription?.status === "trialing" && !s.store.subscription.complimentary;
export const isHold = (s: StoreWithHealth) => s.store.status === "on_hold";

export function inChip(s: StoreWithHealth, chip: HealthChip): boolean {
  switch (chip) {
    case "healthy":
      return s.health.verdict === "Healthy";
    case "attention":
      return s.health.verdict === "Needs attention";
    case "risk":
      return s.health.verdict === "At risk";
    case "trial":
      return isTrial(s);
    case "hold":
      return isHold(s);
    default:
      return true;
  }
}

/** The health column's tag: On hold and Trial first, then the verdict. */
export function healthTag(s: StoreWithHealth): "hold" | "trial" | "risk" | "attention" | "healthy" {
  if (isHold(s)) return "hold";
  if (s.health.verdict === "At risk") return "risk";
  if (s.health.verdict === "Needs attention") return "attention";
  return isTrial(s) ? "trial" : "healthy";
}

/** Paid orders in each of the last 8 weeks, oldest first, for each store. */
export async function weeklyOrders(storeIds: string[], now = new Date()): Promise<Map<string, number[]>> {
  const since = new Date(now.getTime() - 8 * WEEK);
  const rows = storeIds.length
    ? await prisma.storeOrder.findMany({ where: { storeId: { in: storeIds }, status: { in: ["paid", "fulfilled"] }, createdAt: { gte: since } }, select: { storeId: true, createdAt: true } })
    : [];
  const out = new Map(storeIds.map((id) => [id, [0, 0, 0, 0, 0, 0, 0, 0]]));
  for (const r of rows) {
    const back = Math.floor((now.getTime() - r.createdAt.getTime()) / WEEK);
    const weeks = out.get(r.storeId);
    if (weeks && back >= 0 && back < 8) weeks[7 - back] += 1;
  }
  return out;
}

/** The 96 by 28 sparkline of the Stores table. */
export function rowSpark(values: number[]): { line: string; area: string; end: { x: number; y: number } } {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const gap = 90 / (values.length - 1);
  const pts = values.map((v, i) => ({ x: 3 + i * gap, y: hi === lo ? 24 : 24 - ((v - lo) / (hi - lo)) * 20 }));
  const line = curve(pts);
  return { line, area: `${line} L93.0,28 L3.0,28 Z`, end: pts[pts.length - 1] };
}

/** "Today", "Yesterday", "3 Dec", or "None yet". */
export function lastPaidLabel(at: Date | null, now = new Date()): string {
  if (!at) return "None yet";
  const day = (d: Date) => Math.floor((d.getTime() + 2 * 3_600_000) / DAY);
  const gap = day(now) - day(at);
  if (gap <= 0) return "Today";
  if (gap === 1) return "Yesterday";
  return shortDay(at);
}

export function shortDay(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" }).format(d);
}

export function ownerName(s: StoreWithHealth): string {
  const o = s.store.members[0]?.user;
  if (o) return o.name?.trim() || o.email;
  return s.store.pendingOwnerEmail ? "Invite sent" : "No owner yet";
}

export function planName(s: StoreWithHealth): string {
  return s.store.subscription ? getPlan(s.store.subscription.plan).name : "No plan";
}

export function monthly(s: StoreWithHealth): number {
  const sub = s.store.subscription;
  if (!sub || sub.status !== "active") return 0;
  return monthlyCents(sub);
}

export const PLAN_OPTIONS = PLANS.map((p) => ({ id: p.id, label: p.name }));

export function storeTable(stores: StoreWithHealth[], p: StoreTableParams, tags: Map<string, StoreTagId[]> = new Map()) {
  const byPlan = stores.filter((s) => (!p.plan || s.store.subscription?.plan === p.plan) && (!p.tag || (tags.get(s.store.id) ?? []).includes(p.tag)));
  const counts = Object.fromEntries(HEALTH_CHIPS.map((c) => [c.id, byPlan.filter((s) => inChip(s, c.id)).length])) as Record<HealthChip, number>;
  const rows = byPlan.filter((s) => inChip(s, p.show));
  const pages = Math.max(1, Math.ceil(rows.length / STORES_PER_PAGE));
  const page = Math.min(p.page, pages);
  const start = (page - 1) * STORES_PER_PAGE;
  return { counts, total: rows.length, page, pages, from: rows.length ? start + 1 : 0, to: Math.min(start + STORES_PER_PAGE, rows.length), rows: rows.slice(start, start + STORES_PER_PAGE) };
}
