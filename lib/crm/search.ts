// The Kgosi CRM search (CO-search, CO-search-p): stores, owners, plan payments
// owners' support questions and emails Kgosi sent that match the words, read
// from the stores' own data. Callers must have passed requireAdmin(). Every
// list is capped.
import { prisma } from "@/lib/db";
import { formatRand, getPlan } from "@/lib/plans";
import { MONTHS_LONG } from "@/lib/dashboard/figures";
import { alertDay, paymentHref, profileHref, supportHref } from "@/lib/crm/alerts";
import { CRM_MAX_QUERY } from "@/lib/crm/frame";
import type { StoreWithHealth } from "@/lib/crm/health-all";
import type { ICON_NAMES } from "@/app/fonts";

export const PER_GROUP = 20;
export const SEARCH_TYPES = ["stores", "owners", "payments", "support", "emails"] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export interface SearchHit {
  key: string;
  icon: (typeof ICON_NAMES)[number];
  title: string;
  body: string;
  tag: { tone: "risk" | "attention" | "healthy"; icon: (typeof ICON_NAMES)[number]; label: string } | null;
  action: { href: string; label: string };
}

/** The words, trimmed, control characters out, cut to the box's limit. */
export function cleanSearch(raw: unknown): string {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().replace(/\s+/g, " ").slice(0, CRM_MAX_QUERY) : "";
}

const nameOf = (s: { name: string | null; slug: string }) => s.name?.trim() || `kgosi.shop/${s.slug}`;
const monthOf = (d: Date) => MONTHS_LONG[Number(new Intl.DateTimeFormat("en-ZA", { month: "numeric", timeZone: "Africa/Johannesburg" }).format(d)) - 1];

function verdictTag(v: StoreWithHealth["health"]["verdict"]): SearchHit["tag"] {
  if (v === "At risk") return { tone: "risk", icon: "warning", label: "At risk" };
  if (v === "Needs attention") return { tone: "attention", icon: "error", label: "Needs attention" };
  return { tone: "healthy", icon: "check_circle", label: "Healthy" };
}

export async function crmSearch(q: string, stores: StoreWithHealth[]): Promise<Record<SearchType, SearchHit[]>> {
  const empty = { stores: [], owners: [], payments: [], support: [], emails: [] };
  if (!q) return empty;
  const needle = q.toLowerCase();
  const has = (v: string | null | undefined) => !!v && v.toLowerCase().includes(needle);
  const byId = new Map(stores.map((s) => [s.store.id, s]));

  const storeHits = stores.filter((s) => has(s.store.name) || has(s.store.slug)).slice(0, PER_GROUP);
  const storesOut: SearchHit[] = storeHits.map((s) => ({
    key: `s-${s.store.id}`,
    icon: "storefront",
    title: nameOf(s.store),
    body: `${s.store.subscription ? `${getPlan(s.store.subscription.plan).name} plan` : "No plan"} · ${(s.health.reasons[0]?.finding ?? "").replace(/\.$/, "").replace(/^./, (ch) => ch.toLowerCase())}`,
    tag: verdictTag(s.health.verdict),
    action: { href: profileHref(s.store.id), label: "Open profile" },
  }));

  // An owner matches by their name or email, or by their store's name.
  const owners = new Map<string, { since: Date; stores: StoreWithHealth[] }>();
  for (const s of stores) {
    for (const m of s.store.members) {
      if (!(has(m.user.name) || has(m.user.email) || has(s.store.name))) continue;
      const o = owners.get(m.user.id) ?? { since: m.createdAt, stores: [] };
      o.stores.push(s);
      if (m.createdAt < o.since) o.since = m.createdAt;
      owners.set(m.user.id, o);
    }
  }
  const ownersOut: SearchHit[] = [...owners.entries()].slice(0, PER_GROUP).map(([id, o]) => ({
    key: `o-${id}`,
    icon: "person",
    title: `The owner of ${nameOf(o.stores[0].store)}`,
    body: `Store owner since ${alertDay(o.since)} · ${o.stores.length} ${o.stores.length === 1 ? "store" : "stores"}`,
    tag: null,
    action: { href: profileHref(o.stores[0].store.id), label: "Open profile" },
  }));

  // Plan payments of matching stores, and any whose invoice number matches.
  const matchIds = stores.filter((s) => has(s.store.name) || has(s.store.slug)).map((s) => s.store.id);
  const num = /^(?:kg[bri]-?)?0*(\d{1,9})$/i.exec(q)?.[1];
  const payRows = await prisma.planPayment.findMany({
    where: { OR: [{ storeId: { in: matchIds } }, ...(num ? [{ number: Number(num) }] : [])] },
    orderBy: { paidAt: "desc" },
    take: PER_GROUP,
    select: { id: true, storeId: true, number: true, plan: true, amountCents: true, paidAt: true },
  });
  const paymentsOut: SearchHit[] = [];
  for (const s of stores.filter((x) => matchIds.includes(x.store.id))) {
    for (const e of s.planEvents) {
      if (e.kind !== "failed") continue;
      paymentsOut.push({
        key: `f-${e.id}`,
        icon: "credit_card_off",
        title: `${e.amountCents !== null ? formatRand(e.amountCents) : "Plan charge"} · ${alertDay(e.at)}`,
        body: `${nameOf(s.store)} · ${s.store.subscription ? getPlan(s.store.subscription.plan).name : "Plan"} plan for ${monthOf(e.at)}`,
        tag: { tone: "risk", icon: "error", label: "Failed" },
        action: { href: profileHref(s.store.id), label: "Open payment" },
      });
    }
  }
  for (const p of payRows) {
    const s = byId.get(p.storeId);
    if (!s) continue;
    paymentsOut.push({
      key: `p-${p.id}`,
      icon: "credit_card",
      title: `${formatRand(p.amountCents)} · ${alertDay(p.paidAt)}`,
      body: `${nameOf(s.store)} · ${getPlan(p.plan).name} plan for ${monthOf(p.paidAt)}`,
      tag: { tone: "healthy", icon: "check_circle", label: "Paid" },
      action: { href: paymentHref(p.storeId, p.number), label: "Open payment" },
    });
  }

  const like = { contains: q, mode: "insensitive" as const };
  const questionRows = await prisma.supportQuestion.findMany({
    where: { OR: [{ subject: like }, { body: like }, { storeId: { in: matchIds } }] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PER_GROUP,
    select: { id: true, subject: true, status: true, storeId: true, createdAt: true, store: { select: { name: true, slug: true } } },
  });
  const supportOut: SearchHit[] = questionRows.map((r) => ({
    key: `q-${r.id}`,
    icon: "support_agent",
    title: r.subject,
    body: `${nameOf(r.store)} · asked ${alertDay(r.createdAt)}`,
    tag: r.status === "answered" ? { tone: "healthy", icon: "check_circle", label: "Answered" } : { tone: "attention", icon: "schedule", label: "Waiting" },
    action: { href: supportHref(r.id), label: "Open question" },
  }));

  const emailRows = await prisma.emailOutbox.findMany({
    where: { OR: [{ subject: { contains: q, mode: "insensitive" } }, { storeId: { in: matchIds } }] },
    orderBy: { createdAt: "desc" },
    take: PER_GROUP,
    select: { id: true, subject: true, storeId: true, createdAt: true },
  });
  const emailsOut: SearchHit[] = emailRows.map((e) => {
    const s = e.storeId ? byId.get(e.storeId) : undefined;
    return {
      key: `e-${e.id}`,
      icon: "mail",
      title: e.subject,
      body: `${s ? `To the owner of ${nameOf(s.store)}` : "To a shopper or new owner"} · ${alertDay(e.createdAt)}`,
      tag: null,
      action: { href: `/crm/emails/${encodeURIComponent(e.id)}`, label: "View email" },
    };
  });

  return { stores: storesOut, owners: ownersOut, payments: paymentsOut.slice(0, PER_GROUP), support: supportOut, emails: emailsOut };
}
