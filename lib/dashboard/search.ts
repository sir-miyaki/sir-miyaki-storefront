// The owner's search (build plan step 3; designs TH-overview-search and its
// phone version): the words from the frame's search box, matched against this
// store's own products, orders and customers only. Every query is scoped by
// the store's id and goes through Prisma's parameters, never into SQL text.
//
// Customers have no list of their own yet: a customer is a name and email
// that ordered from this store. Each result links to its page; until that
// page's approved screen is built, the link goes to today's older page
// (build plan, "Temporary links"): a product opens today's edit page, an
// order today's order page, a customer their newest order.
import { prisma } from "@/lib/db";
import { formatRand } from "@/lib/plans";
import { LOW_STOCK_AT } from "@/lib/shop/view";
import { shortName } from "./alerts";
import { orderBadge } from "./orders";

import { MAX_QUERY } from "./search-limits";

export { MAX_QUERY };
const TAKE = 20;
/** The longest raw search looked at before any other cleaning. */
export const RAW_QUERY_CAP = 1000;
/** Orders read to find TAKE customers once emails are grouped without case. */
const PEOPLE_SCAN = 200;

export type SearchKind = "products" | "orders" | "customers";
export const SEARCH_KINDS: SearchKind[] = ["products", "orders", "customers"];

export interface SearchRow {
  key: string;
  title: string;
  detail: string;
  href: string;
  /** The order's status, for the tag. */
  tag?: { label: string; paid: boolean };
}

export interface SearchResults {
  query: string;
  products: SearchRow[];
  orders: SearchRow[];
  customers: SearchRow[];
}

/** The words, trimmed, single-spaced, cut to MAX_QUERY, with control characters dropped. */
export function cleanQuery(value: string | string[] | undefined): string {
  const v = Array.isArray(value) ? value[0] : value;
  if (typeof v !== "string") return "";
  const raw = v.slice(0, RAW_QUERY_CAP);
  // eslint-disable-next-line no-control-regex
  return Array.from(raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim())
    .slice(0, MAX_QUERY)
    .join("")
    .trim();
}

export function cleanKind(value: string | string[] | undefined): SearchKind | null {
  const v = Array.isArray(value) ? value[0] : value;
  return SEARCH_KINDS.find((k) => k === v) ?? null;
}

export function stockText(stock: number): string {
  if (stock <= 0) return "Sold out";
  return stock <= LOW_STOCK_AT ? `${stock} left` : "In stock";
}

export function linesText(lines: { name: string }[]): string {
  if (lines.length === 0) return "";
  return lines.length === 1 ? lines[0].name : `${lines[0].name} and ${lines.length - 1} more`;
}

/** The words with LIKE's own characters (\\, % and _) escaped, so they match only themselves. */
export function likeText(query: string): string {
  return query.replace(/[\\%_]/g, "\\$&");
}

/** One row per customer: emails grouped without case, newest order first. */
function byEmail<T extends { email: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const r of rows) {
    const key = r.email.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
    if (out.length === TAKE) break;
  }
  return out;
}

export async function searchStore(store: { id: string; slug: string }, query: string): Promise<SearchResults> {
  const base = `/dashboard/${store.slug}`;
  if (!query) return { query, products: [], orders: [], customers: [] };
  const has = { contains: likeText(query), mode: "insensitive" as const };
  const [products, orders, people] = await Promise.all([
    prisma.storeProduct.findMany({
      where: { storeId: store.id, OR: [{ name: has }, { category: has }] },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      take: TAKE,
      select: { id: true, name: true, priceCents: true, stock: true },
    }),
    prisma.storeOrder.findMany({
      where: { storeId: store.id, OR: [{ reference: has }, { name: has }, { email: has }, { lines: { some: { name: has } } }] },
      orderBy: { createdAt: "desc" },
      take: TAKE,
      select: { reference: true, name: true, totalCents: true, status: true, lines: { orderBy: { id: "asc" }, select: { name: true } } },
    }),
    prisma.storeOrder.findMany({
      where: { storeId: store.id, OR: [{ name: has }, { email: has }] },
      orderBy: { createdAt: "desc" },
      take: PEOPLE_SCAN,
      select: { reference: true, name: true, email: true },
    }),
  ]);
  return {
    query,
    products: products.map((p) => ({
      key: p.id,
      title: p.name,
      detail: `${formatRand(p.priceCents)} · ${stockText(p.stock)}`,
      href: `${base}/products/${encodeURIComponent(p.id)}`,
    })),
    orders: orders.map((o) => ({
      key: o.reference,
      title: `${o.reference} · ${shortName(o.name)}`,
      detail: [linesText(o.lines), formatRand(o.totalCents)].filter(Boolean).join(" · "),
      href: `${base}/orders/${encodeURIComponent(o.reference)}`,
      tag: { label: o.status === "paid" ? "Paid" : orderBadge(o.status).label, paid: o.status === "paid" },
    })),
    customers: byEmail(people).map((c) => ({
      key: c.email,
      title: c.name,
      detail: c.email,
      href: `${base}/orders/${encodeURIComponent(c.reference)}`,
    })),
  };
}
