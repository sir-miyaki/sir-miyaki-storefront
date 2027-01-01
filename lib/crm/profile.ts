// Kgosi CRM client profile for one store: a health verdict with the reasons
// behind it, the plan's payment history, and one timeline of what the data
// already records. Callers must have passed requireAdmin().
//
// Health rules. Each check gives one reason; the verdict is the worst of them:
// any "At risk" reason makes the store At risk, else any "Needs attention"
// reason makes it Needs attention, else it is Healthy. Reasons marked "Not
// counted" are shown but never change the verdict.
//
// At risk
// - Store: the store is on hold, so shoppers can't place orders.
// - Plan: the store has no plan.
// - Plan: the plan is cancelled (whether or not the store is still open until
//   the end of its trial or paid month).
// - Plan: a trial with no card on file has ended.
// - Plan: a trial with a card on file ended TRIAL_GRACE_DAYS (3) or more days
//   ago and its first charge hasn't come in (the moment lib/billing
//   storeTakesOrders stops the store taking orders), or a paying plan's paid
//   month (StoreSubscription.paidUntil) ended more than TRIAL_GRACE_DAYS days
//   ago with no new charge.
// - Charges: the newest plan charge PayFast told us about (PaymentEvent) failed.
// - Charges: a plan charge came in after the plan was cancelled, so the owner
//   was charged for a plan they no longer have and is owed a refund.
// Needs attention
// - Plan: the plan is waiting for the owner's card, so the trial hasn't
//   started and the store can't take orders.
// - Plan: a trial with no card on file ends within TRIAL_WARNING_DAYS (7) days.
// - Plan: a trial's first charge, or a paying plan's next charge, is due but
//   no more than TRIAL_GRACE_DAYS days late (PayFast retries for a few days).
// - Plan: the plan's status isn't one Kgosi knows.
// - Products: the store has no products.
// - Orders: no paid orders (status paid or fulfilled) in the last QUIET_DAYS
//   (30) days. Orders still waiting for payment, failed or cancelled don't
//   count. A store younger than that can't be judged on it, so a new store with
//   no paid orders is Not counted.
// - Owner: the store has no owner yet.
// - Owner: no owner has used Kgosi for QUIET_DAYS days. This reads the owners'
//   sign-in sessions (kgosi_session.updatedAt, which Better Auth refreshes
//   once a day while the session is used). Signing out deletes the session,
//   so with no session on record the check is Not counted.
// A complimentary plan is never charged, so it skips the charge checks; a
// cancelled plan is only checked for a charge that came in after the cancel. There is no column for when a store was put
// on hold or reopened by hand, or when a trial was extended or a plan comped,
// so those don't appear in the history.
import type { StoreSubscription } from "@prisma/client";
import { prisma } from "@/lib/db";
import { TRIAL_GRACE_DAYS, openUntil, trialEndsAt } from "@/lib/billing";
import { formatRand } from "@/lib/plans";
import { CLAIM_PREFIX } from "@/lib/platform";
import { payloadSummary, type getStoreDetail } from "@/lib/crm/queries";
import { formatDate, type BadgeTone } from "@/lib/crm/ui";

const DAY = 86_400_000;
export const QUIET_DAYS = 30;
export const TRIAL_WARNING_DAYS = 7;
export const HISTORY_LIMIT = 50;
export const PLAN_PAYMENT_LIMIT = 20;
export const CLAIM_LIMIT = 5;

export type Severity = "risk" | "attention" | "ok" | "unknown";
export type Verdict = "Healthy" | "Needs attention" | "At risk";

export const SEVERITY: Record<Severity, { text: string; tone: BadgeTone }> = {
  risk: { text: "At risk", tone: "badgeDanger" },
  attention: { text: "Needs attention", tone: "badgeWarn" },
  ok: { text: "Fine", tone: "badgeOk" },
  unknown: { text: "Not counted", tone: "badgeMuted" },
};

const RANK: Record<Severity, number> = { risk: 0, attention: 1, ok: 2, unknown: 3 };

export interface HealthReason {
  check: string;
  finding: string;
  severity: Severity;
}

export interface Health {
  verdict: Verdict;
  tone: BadgeTone;
  reasons: HealthReason[];
}

type PlanFields = Pick<
  StoreSubscription,
  "status" | "complimentary" | "trialEndsAt" | "createdAt" | "cardAddedAt" | "paidUntil" | "cancelledAt"
>;

export type PlanEventKind = "card" | "charge" | "failed" | "cancelled" | "notice" | "rejected";

export interface PlanEvent {
  id: string;
  at: Date;
  kind: PlanEventKind;
  label: string;
  paymentStatus: string | null;
  amountCents: number | null;
}

export interface HealthInput {
  store: { status: string; createdAt: Date };
  sub: PlanFields | null;
  productCount: number;
  /** The store's newest order, if it has any. */
  lastOrderAt: Date | null;
  ownerCount: number;
  /** Newest sign-in session activity of any owner; null when none is on record. */
  ownerLastActiveAt: Date | null;
  /** The plan's PayFast notices, in any order. */
  planEvents: Array<Pick<PlanEvent, "at" | "kind">>;
}

function storeReason(store: HealthInput["store"]): HealthReason {
  if (store.status === "open") return { check: "Store", severity: "ok", finding: "Open." };
  if (store.status === "setup") return { check: "Store", severity: "ok", finding: "Setting up: the owner is still signing up." };
  return { check: "Store", severity: "risk", finding: "On hold. Shoppers can't place orders." };
}

function planReason(sub: PlanFields | null, now: Date): HealthReason {
  const check = "Plan";
  if (!sub) return { check, severity: "risk", finding: "This store has no plan, so it can't take orders." };
  if (sub.complimentary) return { check, severity: "ok", finding: "Complimentary: Kgosi covers the plan and nothing is charged." };
  // How late `due` is: positive once it has passed.
  const late = (due: Date) => now.getTime() - due.getTime();
  const grace = TRIAL_GRACE_DAYS * DAY;
  const trialEnd = trialEndsAt(sub);
  const trialDay = formatDate(trialEnd);
  switch (sub.status) {
    case "cancelled": {
      const until = openUntil(sub, now);
      const when = sub.cancelledAt ? ` on ${formatDate(sub.cancelledAt)}` : "";
      return {
        check,
        severity: "risk",
        finding: until
          ? `Cancelled${when}. The store stays open until ${formatDate(until)}, then goes on hold.`
          : `Cancelled${when}. The plan has run out, so the store doesn't take orders.`,
      };
    }
    case "pending_card":
      return {
        check,
        severity: "attention",
        finding: "Waiting for the owner's card. The trial hasn't started and the store can't take orders yet.",
      };
    case "trialing":
      if (!sub.cardAddedAt) {
        if (late(trialEnd) >= 0) return { check, severity: "risk", finding: `The trial ended on ${trialDay} and no card is on file.` };
        if (-late(trialEnd) <= TRIAL_WARNING_DAYS * DAY) {
          return { check, severity: "attention", finding: `The trial ends on ${trialDay} and no card is on file yet.` };
        }
        return { check, severity: "ok", finding: `On trial until ${trialDay}. No card on file yet.` };
      }
      if (late(trialEnd) >= grace) {
        return {
          check,
          severity: "risk",
          finding: `The trial ended on ${trialDay} and the first charge hasn't come in. The store has stopped taking orders.`,
        };
      }
      if (late(trialEnd) >= 0) {
        return {
          check,
          severity: "attention",
          finding: `The first charge was due on ${trialDay} and hasn't come in yet. PayFast retries for a few days.`,
        };
      }
      return { check, severity: "ok", finding: `On trial until ${trialDay}, with a card on file.` };
    case "active": {
      if (!sub.paidUntil) return { check, severity: "ok", finding: "Paying. No paid month is on record yet." };
      const paidDay = formatDate(sub.paidUntil);
      if (late(sub.paidUntil) > grace) {
        return { check, severity: "risk", finding: `The month paid for ended on ${paidDay} and no new charge has come in.` };
      }
      if (late(sub.paidUntil) >= 0) {
        return {
          check,
          severity: "attention",
          finding: `The next charge was due on ${paidDay} and hasn't come in yet. PayFast retries for a few days.`,
        };
      }
      return { check, severity: "ok", finding: `Paying. Paid until ${paidDay}.` };
    }
    default:
      return { check, severity: "attention", finding: `The plan's status (${sub.status}) isn't one the CRM knows.` };
  }
}

function chargeReason(sub: PlanFields | null, events: HealthInput["planEvents"]): HealthReason | null {
  if (!sub || sub.complimentary) return null;
  if (sub.status === "cancelled") {
    const cancelledAt = sub.cancelledAt;
    if (!cancelledAt) return null;
    let afterCancel: Pick<PlanEvent, "at" | "kind"> | null = null;
    for (const e of events) {
      if (e.kind !== "charge" || e.at.getTime() <= cancelledAt.getTime()) continue;
      if (!afterCancel || e.at.getTime() > afterCancel.at.getTime()) afterCancel = e;
    }
    if (!afterCancel) return null;
    return {
      check: "Charges",
      severity: "risk",
      finding: `A plan charge came in on ${formatDate(afterCancel.at)}, after the plan was cancelled on ${formatDate(cancelledAt)}. Refund it.`,
    };
  }
  let newest: Pick<PlanEvent, "at" | "kind"> | null = null;
  for (const e of events) {
    if (e.kind !== "charge" && e.kind !== "failed") continue;
    if (!newest || e.at.getTime() > newest.at.getTime()) newest = e;
  }
  if (!newest) return null;
  const day = formatDate(newest.at);
  return newest.kind === "failed"
    ? { check: "Charges", severity: "risk", finding: `The last plan charge failed, on ${day}.` }
    : { check: "Charges", severity: "ok", finding: `The last plan charge came in on ${day}.` };
}

function productsReason(count: number): HealthReason {
  if (count === 0) return { check: "Products", severity: "attention", finding: "No products listed yet." };
  return { check: "Products", severity: "ok", finding: `${count} ${count === 1 ? "product" : "products"} listed.` };
}

function ordersReason(input: HealthInput, now: Date): HealthReason {
  const check = "Orders";
  const quietSpan = QUIET_DAYS * DAY;
  const { lastOrderAt } = input;
  if (lastOrderAt && now.getTime() - lastOrderAt.getTime() <= quietSpan) {
    return { check, severity: "ok", finding: `Last paid order on ${formatDate(lastOrderAt)}.` };
  }
  if (now.getTime() - input.store.createdAt.getTime() < quietSpan) {
    return { check, severity: "unknown", finding: `No paid orders yet. The store is less than ${QUIET_DAYS} days old, so this isn't counted.` };
  }
  return {
    check,
    severity: "attention",
    finding: lastOrderAt
      ? `No paid orders in the last ${QUIET_DAYS} days. The last one was on ${formatDate(lastOrderAt)}.`
      : `No paid orders in the last ${QUIET_DAYS} days, and none before.`,
  };
}

function ownerReason(input: HealthInput, now: Date): HealthReason {
  const check = "Owner";
  if (input.ownerCount === 0) return { check, severity: "attention", finding: "No owner yet. The claim link hasn't been used." };
  const last = input.ownerLastActiveAt;
  if (!last) {
    return { check, severity: "unknown", finding: "No sign-in on record. Signing out clears it, so this isn't counted." };
  }
  if (now.getTime() - last.getTime() > QUIET_DAYS * DAY) {
    return { check, severity: "attention", finding: `No owner has used Kgosi since ${formatDate(last)}.` };
  }
  return { check, severity: "ok", finding: `An owner last used Kgosi on ${formatDate(last)}.` };
}

/** The store's health verdict and the reasons behind it, worst first. */
export function storeHealth(input: HealthInput, now = new Date()): Health {
  const reasons = [
    storeReason(input.store),
    planReason(input.sub, now),
    chargeReason(input.sub, input.planEvents),
    productsReason(input.productCount),
    ordersReason(input, now),
    ownerReason(input, now),
  ].filter((r): r is HealthReason => r !== null);
  reasons.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
  if (reasons.some((r) => r.severity === "risk")) return { verdict: "At risk", tone: "badgeDanger", reasons };
  if (reasons.some((r) => r.severity === "attention")) return { verdict: "Needs attention", tone: "badgeWarn", reasons };
  return { verdict: "Healthy", tone: "badgeOk", reasons };
}

const PLAN_EVENT_LABEL: Record<PlanEventKind, string> = {
  card: "Card confirmed by PayFast",
  charge: "Plan charge received",
  failed: "Plan charge failed",
  cancelled: "Cancelled in PayFast",
  notice: "PayFast notice",
  rejected: "Notice rejected",
};

/** PayFast's amount_gross ("575.00") in cents, or null when it isn't a plain amount. */
export function amountToCents(value: string | null): number | null {
  if (value === null || !/^\d{1,9}(\.\d{1,2})?$/.test(value)) return null;
  const [rands, cents = ""] = value.split(".");
  return Number(rands) * 100 + Number(cents.padEnd(2, "0"));
}

/** What one PayFast notice about the plan was. Only payment_status and
 *  amount_gross are read from its payload (see payloadSummary), never the
 *  token or anything else PayFast sent. */
export function planEvent(row: { id: string; valid: boolean; reason: string | null; payload: unknown; createdAt: Date }): PlanEvent {
  const { paymentStatus, amountGross } = payloadSummary(row.payload);
  const status = paymentStatus ? paymentStatus.toUpperCase() : null;
  const amountCents = amountToCents(amountGross);
  // lib/shop/itn records what a notice changed as "<reason>:<applied>".
  const applied = row.reason?.split(":")[1] ?? null;
  let kind: PlanEventKind;
  if (!row.valid) kind = "rejected";
  else if (applied === "card_added" || (status === "COMPLETE" && amountCents === 0)) kind = "card";
  else if (applied === "charge_succeeded" || status === "COMPLETE") kind = "charge";
  else if (status === "FAILED") kind = "failed";
  else if (applied === "subscription_cancelled" || status === "CANCELLED") kind = "cancelled";
  else kind = "notice";
  return { id: row.id, at: row.createdAt, kind, label: PLAN_EVENT_LABEL[kind], paymentStatus, amountCents };
}

/** Who cancelled, as recorded in StoreSubscription.cancelledBy. */
export function cancelledByLabel(by: string | null | undefined): string | null {
  if (!by) return null;
  if (by.startsWith("kgosi:")) return "the Kgosi team";
  if (by === "payfast") return "PayFast";
  return "the owner";
}

const CANCELLED_BY_SHORT: Record<string, string> = { "the Kgosi team": "Kgosi team", PayFast: "PayFast", "the owner": "owner" };

/** What the store pays a month: nothing while it is complimentary. */
export function monthlyCents(sub: Pick<StoreSubscription, "complimentary" | "amountCents">): number {
  return sub.complimentary ? 0 : sub.amountCents;
}

export interface HistoryItem {
  at: Date;
  text: string;
  /** Order the item was added in; breaks ties so later steps show first. */
  seq: number;
}

/** Newest first, cut at `limit`. `total` is how many items there were. */
export function mergeHistory(items: HistoryItem[], limit = HISTORY_LIMIT): { items: HistoryItem[]; total: number } {
  const sorted = [...items].sort((a, b) => b.at.getTime() - a.at.getTime() || b.seq - a.seq);
  return { items: sorted.slice(0, limit), total: items.length };
}

type StoreDetail = NonNullable<Awaited<ReturnType<typeof getStoreDetail>>>;

/** Everything the profile shows beyond getStoreDetail. Every query is bounded. */
export async function getStoreProfile(detail: StoreDetail, now = new Date()) {
  const { store } = detail;
  const sub = store.subscription;
  const ownerIds = store.members.filter((m) => m.role === "owner").map((m) => m.user.id);
  // Each capped list reads one row past its limit, to tell whether it was cut.
  const [eventRows, queuedRows, sentRows, claimRows, lastSession, orderRows, lastPaidOrder] = await Promise.all([
    // The plan's notices carry the store id (lib/shop/itn) or "s_<storeId>".
    prisma.paymentEvent.findMany({
      where: { refId: { in: [store.id, `s_${store.id}`] }, kind: { not: "order" } },
      orderBy: { createdAt: "desc" },
      // One extra row says whether there are more than the page shows.
      take: PLAN_PAYMENT_LIMIT + 1,
      select: { id: true, valid: true, reason: true, payload: true, createdAt: true },
    }),
    prisma.emailOutbox.findMany({
      where: { storeId: store.id },
      orderBy: { createdAt: "desc" },
      take: HISTORY_LIMIT + 1,
      select: { subject: true, createdAt: true },
    }),
    // Sent apart from queued: an email queued long ago can be sent recently.
    prisma.emailOutbox.findMany({
      where: { storeId: store.id, sentAt: { not: null } },
      orderBy: { sentAt: "desc" },
      take: HISTORY_LIMIT + 1,
      select: { subject: true, sentAt: true },
    }),
    prisma.verification.findMany({
      where: { identifier: CLAIM_PREFIX + store.id },
      orderBy: { createdAt: "desc" },
      take: CLAIM_LIMIT + 1,
      select: { createdAt: true, expiresAt: true },
    }),
    // Only the time is read, never the session token.
    ownerIds.length > 0
      ? prisma.session.findFirst({ where: { userId: { in: ownerIds } }, orderBy: { updatedAt: "desc" }, select: { updatedAt: true } })
      : Promise.resolve(null),
    // As many orders as the history can show, so none is skipped between the
    // newest and the oldest item it lists.
    prisma.storeOrder.findMany({
      where: { storeId: store.id },
      orderBy: { createdAt: "desc" },
      take: HISTORY_LIMIT + 1,
      select: { reference: true, totalCents: true, status: true, createdAt: true },
    }),
    // Only an order that was paid for shows the store is selling.
    prisma.storeOrder.findFirst({
      where: { storeId: store.id, status: { in: ["paid", "fulfilled"] } },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
  ]);
  const planEvents = eventRows.slice(0, PLAN_PAYMENT_LIMIT).map(planEvent);
  const queued = queuedRows.slice(0, HISTORY_LIMIT);
  const sent = sentRows.slice(0, HISTORY_LIMIT);
  const claims = claimRows.slice(0, CLAIM_LIMIT);
  const orders = orderRows.slice(0, HISTORY_LIMIT);
  const ownerLastActiveAt = lastSession?.updatedAt ?? null;

  const items: HistoryItem[] = [];
  const add = (at: Date | null | undefined, text: string) => {
    if (at) items.push({ at, text, seq: items.length });
  };
  add(store.createdAt, "Store created.");
  if (sub) add(sub.createdAt, "Plan set up");
  for (const m of store.members) add(m.createdAt, m.role === "owner" ? "An owner joined the store" : "A staff member joined the store");
  for (const c of claims) add(c.createdAt, `Claim link made, valid until ${formatDate(c.expiresAt)}`);
  if (sub) add(sub.cardAddedAt, "Card added");
  for (const e of [...queued].reverse()) add(e.createdAt, `Email queued: ${e.subject}`);
  for (const e of [...sent].reverse()) add(e.sentAt, `Email sent: ${e.subject}`);
  for (const o of [...orders].reverse()) {
    add(o.createdAt, `Order ${o.reference} placed: ${formatRand(o.totalCents)}, now ${o.status.replace(/_/g, " ")}`);
  }
  for (const ev of [...planEvents].reverse()) {
    // The card going on file is already in the history from the plan itself.
    if (ev.kind === "card" && sub?.cardAddedAt) continue;
    add(ev.at, ev.kind === "charge" && ev.amountCents !== null ? `${ev.label}: ${formatRand(ev.amountCents)}` : ev.label);
  }
  if (sub) {
    const by = cancelledByLabel(sub.cancelledBy);
    add(sub.cancelledAt, by ? `Plan cancelled (${CANCELLED_BY_SHORT[by]})` : "Plan cancelled");
    add(sub.planEndHeldAt, "Put on hold: the cancelled plan ran out");
  }

  // A list cut at its limit left out its older rows. Its first row left out
  // marks the cut: the history keeps only what is newer than that, so nothing
  // is skipped, not even a row left out at the same moment as one kept.
  const cutoffs = [
    orderRows[HISTORY_LIMIT]?.createdAt,
    queuedRows[HISTORY_LIMIT]?.createdAt,
    sentRows[HISTORY_LIMIT]?.sentAt,
    claimRows[CLAIM_LIMIT]?.createdAt,
    eventRows[PLAN_PAYMENT_LIMIT]?.createdAt,
  ].filter((d): d is Date => d instanceof Date);
  const cutoff = cutoffs.length > 0 ? Math.max(...cutoffs.map((d) => d.getTime())) : null;
  const kept = cutoff === null ? items : items.filter((h) => h.at.getTime() > cutoff);
  const history = mergeHistory(kept);

  const health = storeHealth(
    {
      store,
      sub,
      productCount: store._count.products,
      lastOrderAt: lastPaidOrder?.createdAt ?? null,
      ownerCount: ownerIds.length,
      ownerLastActiveAt,
      planEvents,
    },
    now,
  );

  return {
    health,
    planEvents,
    planEventsCapped: eventRows.length > PLAN_PAYMENT_LIMIT,
    history,
    /** True when older history exists than the page shows. */
    historyCut: kept.length < items.length || history.total > history.items.length,
    ownerLastActiveAt,
    openUntil: sub && sub.status === "cancelled" ? openUntil(sub, now) : null,
  };
}

export type StoreProfile = Awaited<ReturnType<typeof getStoreProfile>>;
