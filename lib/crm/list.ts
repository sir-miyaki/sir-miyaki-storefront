// Kgosi CRM store list: filters, sorting and paging, shared by the Stores
// page and the CSV download. Callers must have passed the admin check.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { PLANS, isPlanId, type PlanId } from "@/lib/plans";
import { SELL_KINDS, type SellKind } from "@/lib/dashboard/stores";
import { OLDER_KINDS } from "@/lib/dashboard/details";
import { cleanQuery } from "@/lib/crm/queries";

export const PAGE_SIZE = 50;
/** The most rows one CSV download carries. */
export const EXPORT_LIMIT = 5000;
const MAX_PAGE = 10_000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const STATUS_FILTERS = [
  { id: "trialing", label: "On trial" },
  { id: "active", label: "Paying" },
  { id: "pending_card", label: "Waiting for a card" },
  { id: "cancelled", label: "Cancelled" },
  { id: "complimentary", label: "Complimentary" },
  { id: "on_hold", label: "On hold" },
  { id: "no_plan", label: "No plan" },
] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number]["id"];

export const TRIAL_WINDOWS = [7, 14] as const;
export type TrialWindow = (typeof TRIAL_WINDOWS)[number];

export const DEMO_FILTERS = [
  { id: "hide", label: "Hide demo stores" },
  { id: "only", label: "Demo stores only" },
] as const;
export type DemoFilter = (typeof DEMO_FILTERS)[number]["id"];

export const SORTS = [
  { id: "newest", label: "Newest first" },
  { id: "oldest", label: "Oldest first" },
  { id: "name", label: "Name, A to Z" },
  { id: "trial", label: "Trials, ending soonest" },
  { id: "products", label: "Most products" },
] as const;
export type SortId = (typeof SORTS)[number]["id"];

export const PLAN_FILTERS = PLANS.map((p) => ({ id: p.id, label: p.name }));

export type StoreListParams = {
  q: string;
  status: StatusFilter | "";
  plan: PlanId | "";
  kind: SellKind | "";
  trial: TrialWindow | 0;
  demo: DemoFilter | "";
  sort: SortId;
  page: number;
};

export const DEFAULT_PARAMS: StoreListParams = {
  q: "",
  status: "",
  plan: "",
  kind: "",
  trial: 0,
  demo: "",
  sort: "newest",
  page: 1,
};

type RawParams = Record<string, string | string[] | undefined>;

function first(raw: RawParams, key: string): string {
  const v = raw[key];
  const s = Array.isArray(v) ? v[0] : v;
  return typeof s === "string" ? s : "";
}

function oneOf<T extends string>(value: string, allowed: readonly T[]): T | "" {
  return (allowed as readonly string[]).includes(value) ? (value as T) : "";
}

/** Reads the list's URL parameters. Anything unknown falls back to its default. */
export function parseListParams(raw: RawParams): StoreListParams {
  const plan = first(raw, "plan");
  const trial = Number(first(raw, "trial"));
  const page = Number.parseInt(first(raw, "page"), 10);
  return {
    q: cleanQuery(first(raw, "q")),
    status: oneOf(first(raw, "status"), STATUS_FILTERS.map((s) => s.id)),
    plan: isPlanId(plan) ? plan : "",
    kind: oneOf(first(raw, "kind"), SELL_KINDS),
    trial: (TRIAL_WINDOWS as readonly number[]).includes(trial) ? (trial as TrialWindow) : 0,
    demo: oneOf(first(raw, "demo"), DEMO_FILTERS.map((d) => d.id)),
    sort: oneOf(first(raw, "sort"), SORTS.map((s) => s.id)) || "newest",
    page: Number.isFinite(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1,
  };
}

/** True when anything narrows the list: search, a filter, or the trials sort. */
export function isFiltered(p: StoreListParams): boolean {
  return !!(p.q || p.status || p.plan || p.kind || p.trial || p.demo || p.sort === "trial");
}

/** The query string for these parameters, leaving out defaults. Starts with
 *  "?" unless empty. The page number goes in only when `over` sets it. */
export function listQueryString(p: StoreListParams, over: Partial<StoreListParams> = {}): string {
  const all = { ...p, ...over };
  const qs = new URLSearchParams();
  if (all.q) qs.set("q", all.q);
  if (all.status) qs.set("status", all.status);
  if (all.plan) qs.set("plan", all.plan);
  if (all.kind) qs.set("kind", all.kind);
  if (all.trial) qs.set("trial", String(all.trial));
  if (all.demo) qs.set("demo", all.demo);
  if (all.sort !== "newest") qs.set("sort", all.sort);
  if ("page" in over && all.page > 1) qs.set("page", String(all.page));
  const s = qs.toString();
  return s ? `?${s}` : "";
}

function statusWhere(status: StatusFilter): Prisma.StoreWhereInput {
  switch (status) {
    case "complimentary":
      return { subscription: { is: { complimentary: true } } };
    case "on_hold":
      return { status: "on_hold" };
    case "no_plan":
      return { subscription: { is: null } };
    default:
      // Matches the CRM's own labels: a complimentary plan shows as
      // "Complimentary", whatever its status says.
      return { subscription: { is: { status, complimentary: false } } };
  }
}

export function storeWhere(p: StoreListParams, now = new Date()): Prisma.StoreWhereInput {
  const and: Prisma.StoreWhereInput[] = [];
  if (p.q) {
    and.push({
      OR: [
        { name: { contains: p.q, mode: "insensitive" } },
        { slug: { contains: p.q.toLowerCase() } },
        { pendingOwnerEmail: { contains: p.q.toLowerCase() } },
        { members: { some: { role: "owner", user: { email: { contains: p.q, mode: "insensitive" } } } } },
      ],
    });
  }
  if (p.status) and.push(statusWhere(p.status));
  if (p.plan) and.push({ subscription: { is: { plan: p.plan } } });
  // The 7 kinds of Store details and sign-up (approved 28 Dec). A store kept
  // under sign-up's older list counts as its nearest approved kind.
  if (p.kind) {
    const kind = p.kind;
    and.push({ kind: { in: [kind, ...Object.keys(OLDER_KINDS).filter((k) => OLDER_KINDS[k] === kind)] } });
  }
  if (p.trial) {
    and.push({
      subscription: {
        is: {
          status: "trialing",
          complimentary: false,
          trialEndsAt: { gte: now, lte: new Date(now.getTime() + p.trial * DAY_MS) },
        },
      },
    });
  }
  if (p.demo === "hide") and.push({ isDemo: false });
  if (p.demo === "only") and.push({ isDemo: true });
  // Every plan keeps the trial end it once had, so sorting by it across all
  // stores would put long-paying stores first. This sort shows live trials.
  if (p.sort === "trial") and.push({ subscription: { is: { status: "trialing", complimentary: false } } });
  return and.length > 0 ? { AND: and } : {};
}

export function storeOrderBy(sort: SortId): Prisma.StoreOrderByWithRelationInput[] {
  switch (sort) {
    case "oldest":
      return [{ createdAt: "asc" }, { id: "asc" }];
    case "name":
      return [{ name: "asc" }, { id: "asc" }];
    case "trial":
      return [{ subscription: { trialEndsAt: { sort: "asc", nulls: "last" } } }, { id: "asc" }];
    case "products":
      return [{ products: { _count: "desc" } }, { createdAt: "desc" }, { id: "asc" }];
    default:
      return [{ createdAt: "desc" }, { id: "asc" }];
  }
}

const listInclude = {
  subscription: true,
  members: { where: { role: "owner" }, include: { user: { select: { email: true } } } },
  _count: { select: { products: true } },
} satisfies Prisma.StoreInclude;

export type StoreListRow = Prisma.StoreGetPayload<{ include: typeof listInclude }>;

export type StorePage = {
  rows: StoreListRow[];
  total: number;
  page: number;
  pages: number;
  pageSize: number;
};

/** One page of the list. A page past the end shows the last page. */
export async function listStorePage(p: StoreListParams, now = new Date(), pageSize = PAGE_SIZE): Promise<StorePage> {
  const where = storeWhere(p, now);
  const total = await prisma.store.count({ where });
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(p.page, pages);
  const rows = await prisma.store.findMany({
    where,
    orderBy: storeOrderBy(p.sort),
    skip: (page - 1) * pageSize,
    take: pageSize,
    include: listInclude,
  });
  return { rows, total, page, pages, pageSize };
}

/** The query for the CSV download: every match, up to EXPORT_LIMIT. */
export function exportQuery(p: StoreListParams, now = new Date()) {
  return {
    where: storeWhere(p, now),
    orderBy: storeOrderBy(p.sort),
    take: EXPORT_LIMIT,
    include: listInclude,
  } satisfies Prisma.StoreFindManyArgs;
}

/** With ids (Stores' bulk Export), only those stores, whatever the filters. */
export async function listStoresForExport(p: StoreListParams, now = new Date(), ids?: string[]): Promise<StoreListRow[]> {
  const q = exportQuery(p, now);
  return prisma.store.findMany(ids ? { ...q, where: { id: { in: ids } } } : q);
}
