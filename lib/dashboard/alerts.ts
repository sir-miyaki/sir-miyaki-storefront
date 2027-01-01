// The owner's alerts (build plan step 3; designs TH-overview-alerts and its
// phone version): what happened in the store, newest first, split into "New"
// and "Earlier this month". Every alert comes from the store's own data,
// always scoped by its storeId:
//   - "New order KS-1053": an order waiting for PayFast or Paystack to confirm
//     payment, made this month and less than 48 hours ago. An order unpaid
//     after 48 hours shows "Not paid" and leaves the bell, the same as Needs
//     you today (approved 28 Dec).
//   - "KS-1052 is paid": a paid order waiting to be sent.
//   - "Seasonal fruit box is running low": an active product with
//     OWNER_LOW_STOCK_AT (3) or fewer left (and more than none).
//   - "Payments aren’t linked yet": shoppers can't pay the store.
//   - "Your free trial ends on 31 December": a trial with a card on file that
//     ends within TRIAL_ALERT_DAYS.
// What the owner has read is kept in a cookie per store (the time of their
// last "Mark all as read"), so nothing changes in the database. An alert is
// new when it happened after that time.
//
// Each alert links to its page. Until that page's approved screen is built
// the link goes to today's older page (build plan, "Temporary links"): orders
// open today's order page, a product Edit product (FD-edit), PayFast today's
// settings page. The trial opens the built Plan tab.
import type { Store, StoreSubscription } from "@prisma/client";
import { prisma } from "@/lib/db";
import { formatRand } from "@/lib/plans";
import { shownTrialEnd } from "@/lib/billing";
import { OWNER_LOW_STOCK_AT } from "./stock";
import type { ICON_NAMES } from "@/app/fonts";
import { paymentsLinked } from "./overview";
import { WAITING_HOURS } from "./figures-data";

/** Approved 28 Dec: the trial alert starts 3 days before the trial ends. */
export const TRIAL_ALERT_DAYS = 3;
export const ALERTS_COOKIE = "kgosi_alerts_seen";
/** At most this many alerts of each kind, so the page stays quick. */
const PER_KIND = 20;
const DAY = 86_400_000;
const SAST = 2 * 3_600_000;

export interface StoreAlert {
  key: string;
  icon: (typeof ICON_NAMES)[number];
  title: string;
  detail: string;
  href: string;
  at: Date;
  /** Still true now (low stock, not linked, trial ending), not a thing that happened. */
  standing?: boolean;
}

export interface AlertGroups {
  fresh: { alert: StoreAlert; when: string }[];
  earlier: { alert: StoreAlert; when: string }[];
  /** How many happened after the last "Mark all as read": the bell's count. */
  unread: number;
}

type AlertStore = Pick<
  Store,
  "id" | "slug" | "paymentProvider" | "payfastMerchantId" | "payfastMerchantKey" | "paystackSecretKey" | "paystackLinkedAt" | "logoUrl" | "sharedAt" | "createdAt"
> &
  Pick<Store, "colorPrimary" | "colorAccent" | "colorBackground"> & { subscription?: StoreSubscription | null };

export function providerName(provider: string): string {
  return provider === "paystack" ? "Paystack" : "PayFast";
}

/** The first day of this month in South Africa, as a moment. */
export function monthStart(now: Date): Date {
  const local = new Date(now.getTime() + SAST);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - SAST);
}

function sastDayNumber(d: Date): number {
  return Math.floor((d.getTime() + SAST) / DAY);
}

/** "today, 09:12", "yesterday" or "15 Dec", in South Africa's time. */
export function alertWhen(at: Date, now: Date): string {
  const days = sastDayNumber(now) - sastDayNumber(at);
  if (days <= 0) {
    const time = new Intl.DateTimeFormat("en-ZA", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Africa/Johannesburg" }).format(at);
    return `today, ${time}`;
  }
  if (days === 1) return "yesterday";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" }).format(at);
}

/** "Lerato M.": the first name and the last name's first letter. */
export function shortName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return words[0];
  return `${words[0]} ${Array.from(words[words.length - 1])[0].toUpperCase()}.`;
}

function dayMonth(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Africa/Johannesburg" }).format(d);
}

/** Every alert of this store, newest first. */
export async function storeAlerts(store: AlertStore, now = new Date()): Promise<StoreAlert[]> {
  const base = `/dashboard/${store.slug}`;
  const [waiting, paid, low] = await Promise.all([
    prisma.storeOrder.findMany({
      where: {
        storeId: store.id,
        status: "pending_payment",
        createdAt: { gte: new Date(Math.max(monthStart(now).getTime(), now.getTime() - WAITING_HOURS * 3_600_000)) },
      },
      orderBy: { createdAt: "desc" },
      take: PER_KIND,
      select: { reference: true, createdAt: true, paymentProvider: true },
    }),
    prisma.storeOrder.findMany({
      where: {
        storeId: store.id,
        status: "paid",
        OR: [{ paidAt: { gte: monthStart(now) } }, { paidAt: null, createdAt: { gte: monthStart(now) } }],
      },
      orderBy: { createdAt: "desc" },
      take: PER_KIND,
      select: { reference: true, name: true, totalCents: true, paidAt: true, createdAt: true },
    }),
    prisma.storeProduct.findMany({
      where: { storeId: store.id, active: true, stock: { gt: 0, lte: OWNER_LOW_STOCK_AT } },
      orderBy: { updatedAt: "desc" },
      take: PER_KIND,
      select: { id: true, name: true, stock: true, updatedAt: true },
    }),
  ]);
  const alerts: StoreAlert[] = [];
  for (const o of waiting) {
    alerts.push({
      key: `waiting:${o.reference}`,
      icon: "receipt_long",
      title: `New order ${o.reference}`,
      detail: `Waiting for ${providerName(o.paymentProvider)} to confirm payment`,
      href: `${base}/orders/${encodeURIComponent(o.reference)}`,
      at: o.createdAt,
    });
  }
  for (const o of paid) {
    alerts.push({
      key: `paid:${o.reference}`,
      icon: "payments",
      title: `${o.reference} is paid`,
      detail: `${shortName(o.name)} paid ${formatRand(o.totalCents)}`,
      href: `${base}/orders/${encodeURIComponent(o.reference)}`,
      at: o.paidAt ?? o.createdAt,
    });
  }
  for (const p of low) {
    alerts.push({
      key: `low:${p.id}`,
      icon: "inventory",
      title: `${p.name} is running low`,
      detail: `${p.stock} left`,
      href: `${base}/products/${encodeURIComponent(p.id)}`,
      at: p.updatedAt,
      standing: true,
    });
  }
  if (!paymentsLinked(store)) {
    alerts.push({
      key: "unlinked",
      icon: "link",
      title: "Payments aren’t linked yet",
      detail: "Link Paystack or PayFast so shoppers can pay you",
      href: `${base}/settings/payments`,
      at: store.createdAt,
      standing: true,
    });
  }
  const sub = store.subscription;
  if (sub && sub.status === "trialing" && sub.cardAddedAt && !sub.complimentary) {
    const ends = shownTrialEnd(sub, now);
    const from = new Date(ends.getTime() - TRIAL_ALERT_DAYS * DAY);
    if (ends.getTime() > now.getTime() && from.getTime() <= now.getTime()) {
      alerts.push({
        key: "trial",
        icon: "event",
        title: `Your free trial ends on ${dayMonth(ends)}`,
        detail: `Your card is charged ${formatRand(sub.amountCents)} unless you cancel`,
        href: `${base}/settings/plan`,
        at: from,
        standing: true,
      });
    }
  }
  return alerts.sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** The time in the cookie, or none. Anything that isn't a plain number, or
 *  is later than a day from now, is ignored. */
export function parseSeen(value: string | undefined, now = new Date()): Date | null {
  if (!value || !/^\d{1,15}$/.test(value)) return null;
  const at = Number(value);
  if (at > now.getTime() + DAY) return null;
  return new Date(at);
}

/** New: after the last "Mark all as read". Earlier this month: the rest of
 *  this month's. An alert that happened before this month is never shown
 *  under "Earlier this month": one that is still true (standing) stays under
 *  "New", the only other drawn heading, and counts on the bell only while
 *  unread; anything else from before this month is left out. */
export function groupAlerts(alerts: StoreAlert[], seen: Date | null, now = new Date()): AlertGroups {
  const fresh: AlertGroups["fresh"] = [];
  const earlier: AlertGroups["earlier"] = [];
  const start = monthStart(now).getTime();
  let unread = 0;
  for (const alert of alerts) {
    const row = { alert, when: alertWhen(alert.at, now) };
    const isUnread = !seen || alert.at.getTime() > seen.getTime();
    const thisMonth = alert.at.getTime() >= start;
    if (!thisMonth && !alert.standing) continue;
    if (isUnread) unread += 1;
    if (isUnread || !thisMonth) fresh.push(row);
    else earlier.push(row);
  }
  return { fresh, earlier, unread };
}
