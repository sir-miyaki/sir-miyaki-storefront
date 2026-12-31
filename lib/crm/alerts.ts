// The Kgosi CRM's alerts (CO-alerts, CO-alerts-p): what changed in the stores,
// newest first, read from the stores' own data. "Mark all as read" keeps its
// time in a cookie for /crm, so the database never changes (as the owner's
// alerts do, lib/dashboard/alerts-seen.ts). Callers must have passed
// requireAdmin(). New support questions are listed with a Waiting tag while
// they are open.
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { formatRand } from "@/lib/plans";
import { trialEndsAt } from "@/lib/billing";
import { planDocNumbers } from "@/lib/plan-documents";
import { monthStart, parseSeen } from "@/lib/dashboard/alerts";
import { TRIAL_WARNING_DAYS } from "@/lib/crm/profile";
import type { StoreWithHealth } from "@/lib/crm/health-all";
import type { ICON_NAMES } from "@/app/fonts";

export const CRM_ALERTS_COOKIE = "kgosi_crm_alerts_seen";
/** How far back the list reads, and at most how many of each kind. */
export const ALERT_DAYS = 90;
const PER_KIND = 20;
const DAY = 86_400_000;

export interface CrmAlert {
  key: string;
  icon: (typeof ICON_NAMES)[number];
  title: string;
  storeName: string;
  /** What follows the store and the day: "PayFast tries again in a few days." */
  detail: string;
  at: Date;
  storeId: string;
  /** "risk" | "attention" | "waiting": the drawn tag beside the row. */
  tag: "risk" | "attention" | "waiting" | null;
  action: { href: string; label: string };
  /** Still true now (a trial about to end), not a thing that happened. */
  standing?: boolean;
}

/** "15 Dec", in South African time. */
export function alertDay(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" }).format(d);
}

function weekday(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "Africa/Johannesburg" }).format(d);
}

export const profileHref = (storeId: string) => `/crm/stores/${encodeURIComponent(storeId)}`;
export const supportHref = (questionId: string) => `/crm/support?open=${encodeURIComponent(questionId)}`;
export const paymentHref = (storeId: string, number: number) => `${profileHref(storeId)}/billing?doc=${planDocNumbers(number).invoice}`;

/** The question's subject as the alert's line: first letter small, no end stop
 *  ("Help changing store colours?" reads "help changing store colours"). */
export function questionLine(subject: string): string {
  const t = subject.trim().replace(/[.?!]+$/, "");
  const word = t.split(/\s/)[0];
  return /^[A-Z][a-z]+$/.test(word) ? t[0].toLowerCase() + t.slice(1) : t;
}

const nameOf = (s: { name: string | null; slug: string }) => s.name?.trim() || `kgosi.shop/${s.slug}`;

/** Every alert of the last ALERT_DAYS, newest first. */
export async function crmAlerts(stores: StoreWithHealth[], now = new Date()): Promise<CrmAlert[]> {
  const since = new Date(now.getTime() - ALERT_DAYS * DAY);
  const byId = new Map(stores.map((s) => [s.store.id, s]));
  const out: CrmAlert[] = [];
  for (const s of stores) {
    const name = nameOf(s.store);
    const risk = s.health.verdict === "At risk" ? "risk" : null;
    let failed = 0;
    for (const e of s.planEvents) {
      if (e.kind !== "failed" || e.at < since || failed >= PER_KIND) continue;
      failed += 1;
      out.push({ key: `failed-${e.id}`, icon: "credit_card_off", title: "Plan charge failed", storeName: name, detail: "PayFast tries again in a few days.", at: e.at, storeId: s.store.id, tag: risk, action: { href: profileHref(s.store.id), label: "Open profile" } });
    }
    const sub = s.store.subscription;
    if (sub && !sub.complimentary && sub.status === "trialing" && !sub.cardAddedAt) {
      const ends = trialEndsAt(sub);
      const left = ends.getTime() - now.getTime();
      if (left >= 0 && left <= TRIAL_WARNING_DAYS * DAY) {
        out.push({ key: `trial-${s.store.id}`, icon: "hourglass_bottom", title: `Trial ends ${weekday(ends)} with no card`, storeName: name, detail: "no card added yet.", at: new Date(ends.getTime() - TRIAL_WARNING_DAYS * DAY), storeId: s.store.id, tag: "attention", action: { href: profileHref(s.store.id), label: "Open profile" }, standing: true });
      }
    }
    if (s.store.createdAt >= since) {
      const line = sub?.status === "trialing" ? "trial started." : sub?.status === "pending_card" ? "waiting for a card." : "store opened.";
      out.push({ key: `store-${s.store.id}`, icon: "add_business", title: "New store set up", storeName: name, detail: line, at: s.store.createdAt, storeId: s.store.id, tag: null, action: { href: profileHref(s.store.id), label: "Open profile" } });
    }
  }
  const paid = await prisma.planPayment.findMany({ where: { paidAt: { gte: since }, storeId: { in: [...byId.keys()] } }, orderBy: { paidAt: "desc" }, take: PER_KIND * 5, select: { id: true, storeId: true, number: true, plan: true, amountCents: true, paidAt: true } });
  for (const p of paid) {
    const s = byId.get(p.storeId)!;
    out.push({ key: `paid-${p.id}`, icon: "credit_card", title: "Plan charge paid", storeName: nameOf(s.store), detail: `${formatRand(p.amountCents)}.`, at: p.paidAt, storeId: p.storeId, tag: null, action: { href: paymentHref(p.storeId, p.number), label: "Open payment" } });
  }
  const questions = await prisma.supportQuestion.findMany({
    where: { createdAt: { gte: since }, storeId: { in: [...byId.keys()] } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PER_KIND,
    select: { id: true, storeId: true, subject: true, status: true, createdAt: true },
  });
  for (const q of questions) {
    const s = byId.get(q.storeId)!;
    out.push({ key: `question-${q.id}`, icon: "support_agent", title: "New support question", storeName: nameOf(s.store), detail: `${questionLine(q.subject)}.`, at: q.createdAt, storeId: q.storeId, tag: q.status === "open" ? "waiting" : null, action: { href: supportHref(q.id), label: "Open question" } });
  }
  return out.sort((a, b) => b.at.getTime() - a.at.getTime() || a.key.localeCompare(b.key));
}

export interface CrmAlertGroups {
  fresh: CrmAlert[];
  earlier: CrmAlert[];
  /** The bell's count: alerts after the last "Mark all as read". */
  unread: number;
  /** Everything in the window (the All chip). */
  all: number;
}

/** New: after the last "Mark all as read" (or still true). Earlier this month:
 *  this month's that were read. With `everything`, older read ones join Earlier. */
export function groupCrmAlerts(alerts: CrmAlert[], seen: Date | null, now = new Date(), everything = false): CrmAlertGroups {
  const start = monthStart(now).getTime();
  const fresh: CrmAlert[] = [];
  const earlier: CrmAlert[] = [];
  let unread = 0;
  for (const a of alerts) {
    const isUnread = !seen || a.at.getTime() > seen.getTime();
    if (isUnread) {
      unread += 1;
      fresh.push(a);
    } else if (a.at.getTime() >= start || everything) earlier.push(a);
  }
  return { fresh, earlier, unread, all: alerts.length };
}

export async function readCrmSeen(now = new Date()): Promise<Date | null> {
  return parseSeen((await cookies()).get(CRM_ALERTS_COOKIE)?.value, now);
}

export async function markCrmAlertsRead(now = new Date()): Promise<void> {
  (await cookies()).set(CRM_ALERTS_COOKIE, String(now.getTime()), {
    path: "/crm",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 365 * 86_400,
  });
}

/** The bell's count on every CRM page. */
export async function crmNewAlerts(stores: StoreWithHealth[], now = new Date()): Promise<number> {
  const [alerts, seen] = await Promise.all([crmAlerts(stores, now), readCrmSeen(now)]);
  return groupCrmAlerts(alerts, seen, now).unread;
}
