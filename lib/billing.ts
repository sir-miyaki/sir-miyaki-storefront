// A store's Kgosi plan: the free trial, the card on file and cancelling.
//
// Rules (decided 12 Dec 2026):
// - 14-day free trial, no cut of sales. The owner adds a card at sign-up
//   through PayFast; the plan is charged from day 15 unless they cancel.
// - Trial terms are shown before the card step and emailed once the card is
//   on file; a reminder with a cancel link goes out 7 days before the first
//   charge. On staging emails only land in the EmailOutbox table.
// - Cancelling stops future charges. A store whose card is on file stays open
//   until the end of what the owner already has: its free trial, or the month
//   it last paid for (decided 13 Dec 2026). Then the store goes on hold; it is
//   never deleted. One cancelled before a card went on never opens, so
//   cancelling can't buy a free trial. Refunds within 30 days are handled by
//   the Kgosi team.
import type { Prisma, Store, StoreSubscription } from "@prisma/client";
import { prisma } from "@/lib/db";
import { formatRand, getPlan, isPlanId, REFUND_DAYS, TRIAL_DAYS, trialEndFrom } from "@/lib/plans";
import { publicUrl } from "@/lib/secret";
import { planDocNumbers, queuePlanReceipt } from "@/lib/plan-documents";
import { queuePlanCancelled, queueStoreHeld, queueStoreReopened, storeOwners, trialReminderEmail, trialStartEmail, type TrialFacts } from "@/lib/email/owner-emails";
import {
  buildForm,
  cancelSubscription as payfastCancel,
  centsToAmount,
  platformMerchant,
  trialCardMode,
  type Fetcher,
  type PayfastForm,
} from "@/lib/payfast";

const DAY = 86_400_000;
export const REMINDER_DAYS_BEFORE = 7;
/** Days after the trial ends that the CRM still counts a first charge as on time
 *  (PayFast retries a failed charge 3 days later). It no longer closes a store:
 *  see PLAN_FAIL_HOLD_DAYS. */
export const TRIAL_GRACE_DAYS = 3;
/** PayFast tries a failed plan charge again this many days later. Kgosi keeps
 *  no retry date of its own (PayFast sends none), so the CRM's "Next try"
 *  counts from the last failed try. */
export const PAYFAST_RETRY_DAYS = 3;
/** A failed plan charge keeps the store open; this many days after the first
 *  failed try with no payment, the store goes on hold (OS-plan-failed and
 *  EM-plan-failed, approved 18 Dec). Counts for the first charge after the
 *  free trial too. */
export const PLAN_FAIL_HOLD_DAYS = 10;

export type SubState = "pending_card" | "trialing" | "active" | "cancelled";

export function trialEndsAt(sub: Pick<StoreSubscription, "trialEndsAt" | "createdAt">): Date {
  return sub.trialEndsAt ?? new Date(sub.createdAt.getTime() + TRIAL_DAYS * DAY);
}

/** yyyy-mm-dd in South African time, as PayFast's billing_date wants. */
export function sastDate(d: Date): string {
  return new Date(d.getTime() + 2 * 3_600_000).toISOString().slice(0, 10);
}

export function formatDay(d: Date): string {
  return d.toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" });
}

/** Whether shoppers can place orders: the store is open and its plan is live. */
export function storeTakesOrders(store: Pick<Store, "status">, sub: StoreSubscription | null, now = new Date()): boolean {
  if (store.status !== "open" || !sub) return false;
  if (sub.complimentary) return true;
  // A trial or paying plan whose charge failed stays open until
  // PLAN_FAIL_HOLD_DAYS after the first failed try (OS-plan-failed). A store
  // a Kgosi admin reopened after that hold takes orders again for that charge.
  if (sub.status === "active" || sub.status === "trialing") return !chargeOverdue(sub, now) || heldForThisCharge(sub, now);
  // A cancelled plan keeps the store open until the trial or paid month it
  // already had ends, but only if a card went on file: a plan that never had a
  // card never took orders, and cancelling it must not open the store for a
  // free trial.
  if (sub.status === "cancelled") return openUntil(sub, now) !== null;
  return false;
}

const SAST_OFFSET = 2 * 3_600_000;

/** The South African calendar day that `d` falls on, as midnight UTC of that date. */
function sastDay(d: Date): Date {
  const shifted = new Date(d.getTime() + SAST_OFFSET);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()));
}

/** The moment (midnight, South African time) after the month a charge on
 *  `chargedAt` paid for. PayFast bills by date: the first charge falls on the
 *  trial's end date and then on that date each month (it may retry a failed
 *  one a few days later). So this works in whole South African days: a charge
 *  any time on the charge date pays for the month that starts that day, even
 *  if it comes in earlier in the day than the trial ended. */
export function paidMonthEnd(trialEnd: Date, chargedAt: Date): Date {
  return paidMonth(trialEnd, chargedAt).end;
}

/** The month a charge pays for: from the charge date's monthly anniversary of
 *  the trial's end, to the next one (both at midnight, South African time). */
export function paidMonth(trialEnd: Date, chargedAt: Date): { start: Date; end: Date } {
  const anchor = sastDay(trialEnd);
  const day = sastDay(chargedAt);
  let months = 0;
  if (day.getTime() >= anchor.getTime()) {
    months = (day.getUTCFullYear() - anchor.getUTCFullYear()) * 12 + (day.getUTCMonth() - anchor.getUTCMonth());
    if (addMonths(anchor, months).getTime() > day.getTime()) months -= 1;
  }
  return {
    start: new Date(addMonths(anchor, months).getTime() - SAST_OFFSET),
    end: new Date(addMonths(anchor, months + 1).getTime() - SAST_OFFSET),
  };
}

/** `d` moved by whole calendar months, keeping the time of day. A day that the
 *  target month doesn't have (the 31st, say) becomes that month's last day. */
export function addMonths(d: Date, months: number): Date {
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
  target.setUTCHours(d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds());
  return target;
}

type FailFields = Pick<StoreSubscription, "status" | "complimentary" | "chargeFailedAt" | "trialEndsAt" | "createdAt"> & {
  paidUntil?: Date | null;
};

/** The first try of the charge that is still unpaid, or null when nothing is
 *  owed. PayFast's FAILED notice records it; without one, the charge date
 *  counts as the first try (the trial's end for the first charge, the end of
 *  the paid month after that), so a charge that never came in at all is held
 *  on the same day as one PayFast told us failed. */
export function firstFailedTry(sub: FailFields, now = new Date()): Date | null {
  if (sub.complimentary || (sub.status !== "trialing" && sub.status !== "active")) return null;
  if (sub.chargeFailedAt) return sub.chargeFailedAt;
  const due = sub.status === "trialing" ? trialEndsAt(sub) : (sub.paidUntil ?? null);
  return due && due.getTime() <= now.getTime() ? due : null;
}

/** The day the store goes on hold if the failed charge is still unpaid. */
export function failHoldDay(sub: FailFields, now = new Date()): Date | null {
  const first = firstFailedTry(sub, now);
  return first ? new Date(first.getTime() + PLAN_FAIL_HOLD_DAYS * DAY) : null;
}

/** Whether a failed plan charge has gone unpaid for PLAN_FAIL_HOLD_DAYS. */
export function chargeOverdue(sub: FailFields, now = new Date()): boolean {
  const hold = failHoldDay(sub, now);
  return hold !== null && hold.getTime() <= now.getTime();
}

/** Whether this charge's hold was already applied once (a Kgosi admin who
 *  then reopens the store has the last word for that charge). */
export function heldForThisCharge(sub: FailFields & Pick<StoreSubscription, "failHeldAt">, now = new Date()): boolean {
  const first = firstFailedTry(sub, now);
  return !!(sub.failHeldAt && first && sub.failHeldAt.getTime() >= first.getTime());
}

/** Records PayFast's first failed try since the last payment. Later failed
 *  tries keep the first one, so the hold day never moves. Returns true only
 *  for the first failed try of a charge (EM-plan-failed goes out then). */
export async function chargeFailed(storeId: string, now = new Date()): Promise<boolean> {
  const res = await prisma.storeSubscription.updateMany({
    where: { storeId, chargeFailedAt: null, status: { in: ["trialing", "active"] }, complimentary: false },
    data: { chargeFailedAt: now },
  });
  return res.count > 0;
}

/** Why a store is on hold: Store.holdReason. */
export const HOLD_UNPAID = "plan_unpaid";
export const HOLD_ENDED = "plan_ended";
export const HOLD_ADMIN = "kgosi";

/** Puts stores whose failed plan charge has gone unpaid for
 *  PLAN_FAIL_HOLD_DAYS on hold (never deletes them). Pass a store id, or a
 *  list, to check just those. A store a Kgosi admin reopened after its hold
 *  is left open for that charge. Returns how many changed. */
export async function holdUnpaidPlans(storeIds?: string | string[], now = new Date()): Promise<number> {
  const only = storeIds === undefined ? {} : { storeId: { in: Array.isArray(storeIds) ? storeIds : [storeIds] } };
  const candidates = await prisma.storeSubscription.findMany({
    where: { status: { in: ["trialing", "active"] }, complimentary: false, store: { status: "open" }, ...only },
  });
  const due = candidates.filter((s) => chargeOverdue(s, now) && !heldForThisCharge(s, now));
  let changed = 0;
  for (const s of due) {
    // Only a store still open, with this plan unchanged since it was read,
    // is changed; in the same transaction the plan records that this
    // charge's hold was applied.
    const count = await prisma.$transaction(async (tx) => {
      const res = await tx.store.updateMany({
        where: { id: s.storeId, status: "open", subscription: { updatedAt: s.updatedAt } },
        data: { status: "on_hold", holdReason: HOLD_UNPAID },
      });
      if (res.count > 0) await tx.storeSubscription.update({ where: { storeId: s.storeId }, data: { failHeldAt: now } });
      return res.count;
    });
    changed += count;
    // EM-store-onhold, once per charge. A lost email never undoes the hold.
    if (count > 0) await safely(() => queueStoreHeld(s.storeId, "unpaid", now), "store on hold");
  }
  return changed;
}

type EndFields = Pick<StoreSubscription, "cardAddedAt" | "trialEndsAt" | "createdAt"> & { paidUntil?: Date | null };

/** Whether a cancelled plan has run out, so its store goes on hold. */
export function planEnded(sub: (EndFields & Pick<StoreSubscription, "status" | "complimentary">) | null, now = new Date()): boolean {
  if (!sub || sub.complimentary || sub.status !== "cancelled") return false;
  return openUntil(sub, now) === null;
}

/** Whether this cancel's store was already put on hold once. A Kgosi admin
 *  who then reopens the store has the last word, so it isn't held again. */
function heldForThisCancel(sub: Pick<StoreSubscription, "planEndHeldAt" | "cancelledAt">): boolean {
  if (!sub.planEndHeldAt) return false;
  return !sub.cancelledAt || sub.planEndHeldAt.getTime() >= sub.cancelledAt.getTime();
}

/** Puts stores whose cancelled plan has run out on hold (never deletes
 *  them). Pass a store id, or a list of them, to check just those. Returns
 *  how many changed. */
export async function holdEndedPlans(storeIds?: string | string[], now = new Date()): Promise<number> {
  const only = storeIds === undefined ? {} : { storeId: { in: Array.isArray(storeIds) ? storeIds : [storeIds] } };
  const candidates = await prisma.storeSubscription.findMany({
    where: { status: "cancelled", complimentary: false, store: { status: "open" }, ...only },
  });
  const ids = candidates.filter((s) => planEnded(s, now) && !heldForThisCancel(s)).map((s) => s.storeId);
  if (ids.length === 0) return 0;
  // Only a store that is still open and still cancelled is changed, so a plan
  // restarted or a store held at the same moment is left as it is. The plan
  // records that this cancel's hold was applied.
  const [res] = await prisma.$transaction([
    prisma.store.updateMany({
      where: { id: { in: ids }, status: "open", subscription: { status: "cancelled", complimentary: false } },
      data: { status: "on_hold", holdReason: HOLD_ENDED },
    }),
    prisma.storeSubscription.updateMany({
      where: { storeId: { in: ids }, status: "cancelled" },
      data: { planEndHeldAt: new Date() },
    }),
  ]);
  if (res.count > 0) {
    // EM-store-ended, once per cancel, for a plan whose paid month ran out
    // (a free-trial cancel already had EM-plan-cancelled-trial, which says
    // when the store goes on hold; no ended email is drawn for it).
    const held = await prisma.store.findMany({
      where: { id: { in: ids }, status: "on_hold", holdReason: HOLD_ENDED },
      select: { id: true, subscription: { select: { paidUntil: true, cardAddedAt: true, trialEndsAt: true, createdAt: true } } },
    });
    for (const h of held) {
      const sub = h.subscription;
      if (!sub?.paidUntil || sub.paidUntil.getTime() <= trialEndsAt(sub).getTime()) continue;
      const endedAt = sub.paidUntil;
      await safely(() => queueStoreHeld(h.id, "ended", endedAt), "plan ended");
    }
  }
  return res.count;
}

/** Runs an email step; a failure is logged (no details) and never undoes the change. */
async function safely(step: () => Promise<void>, what: string): Promise<void> {
  try {
    await step();
  } catch {
    console.error(`billing: couldn't queue the ${what} email`);
  }
}

/** Whether this plan is still waiting for its first card (and so its trial
 *  hasn't started counting yet). */
export function awaitingCard(sub: Pick<StoreSubscription, "status" | "cardAddedAt" | "complimentary">): boolean {
  return sub.status === "pending_card" && !sub.cardAddedAt && !sub.complimentary;
}

/** The trial end to show the owner. A plan still waiting for its card gets a
 *  full trial from the day the card goes on, so it never shows a date earlier
 *  than a full trial from today, even before restartTrialIfStale has run. */
export function shownTrialEnd(sub: Pick<StoreSubscription, "status" | "cardAddedAt" | "complimentary" | "trialEndsAt" | "createdAt">, now = new Date()): Date {
  const stored = trialEndsAt(sub);
  if (!awaitingCard(sub)) return stored;
  const fresh = trialEndFrom(now);
  return stored.getTime() >= fresh.getTime() ? stored : fresh;
}

/** The day a cancelled plan's store stops taking orders and goes on hold:
 *  the end of its free trial or of the month it last paid for, whichever is
 *  later. Null when it already doesn't take orders (no card ever went on, or
 *  both are over). */
export function openUntil(sub: EndFields, now = new Date()): Date | null {
  if (!sub.cardAddedAt) return null;
  const trial = trialEndsAt(sub);
  const end = sub.paidUntil && sub.paidUntil.getTime() > trial.getTime() ? sub.paidUntil : trial;
  return end.getTime() > now.getTime() ? end : null;
}

export function trialTerms(sub: Pick<StoreSubscription, "plan" | "amountCents" | "trialEndsAt" | "createdAt">): string[] {
  const plan = getPlan(sub.plan);
  const end = trialEndsAt(sub);
  const reminder = new Date(end.getTime() - REMINDER_DAYS_BEFORE * DAY);
  return [
    `Your ${TRIAL_DAYS}-day free trial ends on ${formatDay(end)}. Kgosi takes no cut of your sales, during the trial or after it.`,
    `Unless you cancel before then, your card is charged ${formatRand(sub.amountCents)} for the ${plan.name} plan on ${formatDay(end)}, and then every month on that day.`,
    `We'll email you a reminder with a cancel link on ${formatDay(reminder)}.`,
    `You can cancel any time from your dashboard. If you're charged and change your mind, ask for a refund within ${REFUND_DAYS} days.`,
  ];
}

/** The PayFast form that puts the owner's card on file. The first charge is
 *  on the day the trial ends; nothing is charged today. */
export function cardForm(store: Pick<Store, "id" | "slug" | "name"> & Partial<Pick<Store, "status">>, sub: StoreSubscription, email: string): PayfastForm | null {
  const creds = platformMerchant();
  if (!creds) return null;
  const plan = getPlan(sub.plan);
  const base = publicUrl();
  // A store still in sign-up (lib/signup.ts) has no name yet, and PayFast
  // sends the owner back to the sign-up steps rather than its dashboard.
  const signingUp = store.status === "setup";
  const common = {
    return_url: signingUp ? `${base}/signup/store` : `${base}/dashboard/${store.slug}/billing?card=done`,
    cancel_url: signingUp ? `${base}/signup/card?plan=${plan.id}` : `${base}/dashboard/${store.slug}/billing?card=cancelled`,
    notify_url: `${base}/api/payfast/itn`,
    email_address: email,
    m_payment_id: `s_${store.id}`,
    amount: "0.00",
    item_name: (signingUp || !store.name ? `Kgosi ${plan.name} plan` : `Kgosi ${plan.name} plan for ${store.name}`).slice(0, 100),
    item_description: `Free trial, then ${formatRand(sub.amountCents)} a month`.slice(0, 255),
    // The plan this form is for. PayFast signs it back in its notice, so the
    // card goes on for the plan the owner actually sent to PayFast, even if
    // another tab changed the plan meanwhile (cardAdded).
    custom_str1: plan.id,
  };
  if (trialCardMode() === "tokenization") {
    return buildForm(creds, { ...common, subscription_type: "2" });
  }
  return buildForm(creds, {
    ...common,
    subscription_type: "1",
    billing_date: sastDate(trialEndsAt(sub)),
    recurring_amount: centsToAmount(sub.amountCents),
    frequency: "3",
    cycles: "0",
  });
}

/** The free trial counts from the day the card is added. A plan still
 *  waiting for its card whose stored end date is older than a full trial from
 *  `now` is moved forward to that, so the date shown to the owner, the
 *  billing_date sent to PayFast and the stored date all agree. Call it before
 *  building cardForm or trialTerms for a pending plan. Returns the plan as it
 *  now stands. */
export async function restartTrialIfStale(sub: StoreSubscription, now = new Date()): Promise<StoreSubscription> {
  if (!awaitingCard(sub)) return sub;
  const fresh = trialEndFrom(now);
  // Compare whole days in South African time, so reloading the page during
  // the day doesn't move the date (or PayFast's billing_date) each time.
  if (sub.trialEndsAt && sastDate(sub.trialEndsAt) >= sastDate(fresh)) return sub;
  // The conditions are in the update itself, so a card that has just gone on
  // file, or a cancel or comp made at the same moment, is never changed.
  const moved = await prisma.storeSubscription.updateMany({
    where: {
      storeId: sub.storeId,
      status: "pending_card",
      cardAddedAt: null,
      complimentary: false,
      OR: [{ trialEndsAt: null }, { trialEndsAt: { lt: fresh } }],
    },
    data: { trialEndsAt: fresh },
  });
  if (moved.count > 0) return { ...sub, trialEndsAt: fresh };
  // Something else changed the plan first: show what is stored now.
  return (await prisma.storeSubscription.findUnique({ where: { storeId: sub.storeId } })) ?? sub;
}

/** What the trial emails say, for one owner. */
function trialFacts(sub: StoreSubscription, name: string, storeName: string, planHref: string): TrialFacts {
  return { name, storeName, planHref, plan: sub.plan, amountCents: sub.amountCents, end: trialEndsAt(sub) };
}

/** The store step named a store whose trial reminder is still waiting: the
 *  reminder was written while the store was "your store", so it is written
 *  again with the store's name and its own Plan tab. */
export async function refreshTrialReminder(storeId: string): Promise<void> {
  const sub = await prisma.storeSubscription.findUnique({ where: { storeId }, include: { store: true } });
  if (!sub || sub.store.status !== "open" || !sub.store.name) return;
  const site = publicUrl();
  const href = `${site}/dashboard/${sub.store.slug}/settings/plan`;
  for (const owner of await storeOwners(storeId)) {
    const email = trialReminderEmail(trialFacts(sub, owner.name, sub.store.name, href), site, REMINDER_DAYS_BEFORE);
    // A row the sender may already have tried keeps its words: Resend holds
    // them under that row's idempotency key. So the old row is cancelled
    // (only while no server holds it) and a new row, with a new key, takes
    // its place at the same time.
    const now = new Date();
    const waiting = await prisma.emailOutbox.findMany({
      where: { storeId, to: owner.email, kind: "trial_reminder", sentAt: null, failedAt: null },
      select: { id: true, sendAfter: true },
    });
    for (const old of waiting) {
      await prisma.$transaction(async (tx) => {
        const cancelled = await tx.emailOutbox.updateMany({
          where: { id: old.id, sentAt: null, failedAt: null, OR: [{ sendingUntil: null }, { sendingUntil: { lt: now } }] },
          data: { failedAt: now, sendingUntil: null, lastError: "replaced" },
        });
        if (cancelled.count === 0) return;
        await tx.emailOutbox.create({
          data: { to: owner.email, storeId, kind: "trial_reminder", subject: email.subject, body: email.text, html: email.html, sendAfter: old.sendAfter },
        });
      });
    }
  }
}

/** PayFast confirmed the card (verified ITN). Moves the plan into its trial
 *  and queues the trial terms email and the reminder. The trial end date is
 *  left as it is: restartTrialIfStale set it when the owner opened the card
 *  form, and PayFast already has it as the first billing date. */
export async function cardAdded(storeId: string, token: string | null, fetcher?: Fetcher, formPlan?: string | null): Promise<void> {
  const sub = await prisma.storeSubscription.findUnique({ where: { storeId }, include: { store: true } });
  if (!sub || sub.cardAddedAt) return;
  const now = new Date();
  // The plan of the form the owner sent to PayFast (its signed custom_str1):
  // PayFast bills that one, so the plan is set to it.
  const sent = isPlanId(formPlan) ? getPlan(formPlan) : null;
  const planData = sent && sent.id !== sub.plan ? { plan: sent.id, amountCents: sent.priceCents } : {};
  // Only a plan that is still waiting for its card and isn't cancelled starts
  // the trial. The condition is in the update itself, so an owner who cancels
  // at the same moment can't be revived.
  const started = await prisma.storeSubscription.updateMany({
    where: { storeId, cardAddedAt: null, status: { not: "cancelled" } },
    data: { status: "trialing", cardAddedAt: now, payfastToken: token, cancelledAt: null, cancelledBy: null, ...planData },
  });
  if (started.count === 0) {
    // The owner cancelled before PayFast told us the card went on file. Keep
    // the plan cancelled and stop PayFast's subscription so nothing is charged.
    const stopped = await prisma.storeSubscription.updateMany({
      where: { storeId, cardAddedAt: null, status: "cancelled" },
      data: { cardAddedAt: now, payfastToken: token },
    });
    if (stopped.count === 0) return;
    const creds = platformMerchant();
    let ok = false;
    try {
      ok = token !== null && creds !== null && (await payfastCancel(creds, token, fetcher));
    } catch {
      ok = false;
    }
    if (!ok) console.error(`billing: couldn't stop the PayFast subscription for cancelled store ${storeId}; cancel it in PayFast by hand`);
    return;
  }
  const updated = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } });
  const end = trialEndsAt(updated);
  // A store still in sign-up has no name or address of its own yet (it gets
  // them on the next step), so these emails name it "your store" and link
  // the owner's list of stores, which always works.
  const signingUp = sub.store.status === "setup";
  const storeName = signingUp || !sub.store.name ? "your store" : sub.store.name;
  const cancelLink = signingUp ? `${publicUrl()}/dashboard` : `${publicUrl()}/dashboard/${sub.store.slug}/settings/plan`;
  const site = publicUrl();
  const remindAt = new Date(Math.max(now.getTime(), end.getTime() - REMINDER_DAYS_BEFORE * DAY));
  for (const owner of await storeOwners(storeId)) {
    const facts = trialFacts(updated, owner.name, storeName, cancelLink);
    const start = trialStartEmail(facts, site, REMINDER_DAYS_BEFORE);
    // Always 7 for a real 14-day trial; a shorter one counts what is left.
    const reminder = trialReminderEmail(facts, site, Math.max(1, Math.round((end.getTime() - remindAt.getTime()) / DAY)));
    await prisma.emailOutbox.createMany({
      data: [
        { to: owner.email, storeId, kind: "trial_terms", subject: start.subject, body: start.text, html: start.html, sendAfter: now },
        { to: owner.email, storeId, kind: "trial_reminder", subject: reminder.subject, body: reminder.text, html: reminder.html, sendAfter: remindAt },
      ],
    });
  }
}

/** PayFast's id for a payment: digits only (its pf_payment_id). */
const PF_PAYMENT_ID_RE = /^\d{1,20}$/;

export { planDocNumbers };

/** A monthly charge went through (verified ITN). Records the end of the
 *  month it paid for, so a later cancel keeps the store open until then, and
 *  keeps the payment (with PayFast's id) for the owner's Plan tab, once. */
export interface VerifiedCharge {
  /** PayFast's pf_payment_id from the notice. */
  pfPaymentId: string | null;
  /** The plan and amount the notice was checked against (verifyItn), so a plan
   *  change that lands in between can't change what is recorded. */
  plan: string;
  amountCents: number;
  /** A notice at the old plan's price that arrived after the switch. */
  late?: boolean;
}

export async function chargeSucceeded(storeId: string, now = new Date(), charge?: VerifiedCharge): Promise<void> {
  const sub = await prisma.storeSubscription.findUnique({ where: { storeId } });
  // A late notice for the old plan's last payment, after the switch, pays for
  // the old plan's month, not the one it happens to arrive in.
  const until = charge?.late ? (sub?.previousPlanUntil ?? null) : null;
  const month = !sub
    ? null
    : until
      ? { start: new Date(addMonths(new Date(until.getTime() + SAST_OFFSET), -1).getTime() - SAST_OFFSET), end: until }
      : paidMonth(trialEndsAt(sub), now);
  const paid = month ? month.end : null;
  const kept = sub && month && charge ? await recordPlanPayment(sub, month, now, charge) : null;
  // A cancelled plan stays cancelled even if PayFast still charged it; that
  // charge needs a refund, so it is flagged for the Kgosi team. A charge told
  // to us twice, or late, never moves the paid month backwards.
  const res = await prisma.storeSubscription.updateMany({
    where: { storeId, status: { not: "cancelled" } },
    data: { status: "active", chargeFailedAt: null },
  });
  // A store held for this unpaid charge opens again as soon as it is paid
  // (OS-plan-failed: "it opens again as soon as you pay"). A store on hold
  // for another reason (a Kgosi admin held it later) stays on hold.
  if (res.count > 0 && sub?.failHeldAt) {
    await prisma.$transaction([
      prisma.store.updateMany({ where: { id: storeId, status: "on_hold", holdReason: HOLD_UNPAID }, data: { status: "open", holdReason: null } }),
      prisma.storeSubscription.updateMany({ where: { storeId }, data: { failHeldAt: null } }),
    ]).then(async ([reopened]) => {
      // EM-store-reopened, once per reopening.
      if (reopened.count > 0) await safely(() => queueStoreReopened(storeId, now), "store reopened");
    });
  }
  if (res.count === 0) {
    console.error(`billing: PayFast charged cancelled store ${storeId}; refund it and cancel the subscription in PayFast`);
  } else {
    if (paid) {
      await prisma.storeSubscription.updateMany({
        where: { storeId, OR: [{ paidUntil: null }, { paidUntil: { lt: paid } }] },
        data: { paidUntil: paid },
      });
    }
    // The owner moved plan (FG-confirm) and PayFast has now charged the new
    // plan's price: from this verified payment on, it is the store's plan.
    if (charge && isPlanId(charge.plan) && charge.plan === sub?.nextPlan) {
      await prisma.storeSubscription.updateMany({
        where: { storeId, nextPlan: charge.plan },
        data: {
          plan: charge.plan,
          amountCents: charge.amountCents,
          nextPlan: null,
          nextPlanFrom: null,
          previousPlan: sub.plan,
          previousAmountCents: sub.amountCents,
          previousPlanUntil: month ? month.start : now,
        },
      });
    }
  }
  // The receipt comes last, so nothing about the email can stop the plan
  // being marked paid. It is queued once per owner however often PayFast
  // tells us (EmailOutbox.dedupeKey), and a notice told again after a failure
  // queues it then.
  if (kept !== null) {
    try {
      await queuePlanReceipt(storeId, kept);
    } catch {
      console.error(`billing: couldn't queue the plan receipt for store ${storeId}, payment ${kept}`);
    }
  }
}

/** Keeps one plan payment per PayFast payment. Money PayFast took is always
 *  recorded, even on a cancelled plan, marked as owed back so the Kgosi team
 *  refunds it and the owner still has its receipt. A notice told twice is kept
 *  once, and uses no second number.
 *
 *  Numbers come from one sequence for all of Kgosi, as a seller numbers its
 *  invoices: so an owner can tell roughly how many plan payments Kgosi has
 *  taken. Decided 23 Dec 2026 as acceptable; a per-store count would break the
 *  one numbered series Kgosi's own books need. */
async function recordPlanPayment(
  sub: StoreSubscription,
  month: { start: Date; end: Date },
  now: Date,
  charge: VerifiedCharge,
): Promise<number | null> {
  const id = (charge.pfPaymentId ?? "").trim();
  if (!PF_PAYMENT_ID_RE.test(id)) {
    console.error(`billing: plan charge for store ${sub.storeId} came without a usable PayFast payment id`);
    return null;
  }
  const already = async (): Promise<number | null> => {
    const seen = await prisma.planPayment.findUnique({ where: { pfPaymentId: id }, select: { storeId: true, number: true } });
    if (!seen) return null;
    if (seen.storeId !== sub.storeId) {
      console.error(`billing: PayFast payment ${id} for store ${sub.storeId} is already kept for another store`);
      return null;
    }
    return seen.number;
  };
  const seen = await prisma.planPayment.findUnique({ where: { pfPaymentId: id }, select: { id: true } });
  if (seen) return already();
  let kept: { number: number };
  try {
    kept = await prisma.planPayment.create({
      data: {
        storeId: sub.storeId,
        plan: charge.plan,
        amountCents: charge.amountCents,
        periodStart: month.start,
        periodEnd: month.end,
        paidAt: now,
        pfPaymentId: id,
        refundDue: sub.status === "cancelled",
      },
      select: { number: true },
    });
  } catch (e) {
    if ((e as { code?: string }).code !== "P2002") throw e;
    // Two notices for the same payment arrived together; the other one kept it.
    return already();
  }
  return kept.number;
}

/** What the Plan tab shows of each payment. */
const PLAN_PAYMENT_FIELDS = {
  number: true,
  plan: true,
  amountCents: true,
  periodStart: true,
  periodEnd: true,
  paidAt: true,
  refundDue: true,
} as const;

/** A store's plan payments, newest first, with their invoice and receipt
 *  numbers. Callers check that the person may see this store first. */
export async function planPayments(storeId: string) {
  const rows = await prisma.planPayment.findMany({
    where: { storeId },
    orderBy: [{ paidAt: "desc" }, { number: "desc" }],
    select: PLAN_PAYMENT_FIELDS,
  });
  return rows.map((r) => ({ ...r, ...planDocNumbers(r.number) }));
}

export type CancelResult = { ok: true; payfastCancelled: boolean | null } | { ok: false; reason: string };

/** Stops future charges. The store stays open until the end of its trial or
 *  of the month it last paid for, then goes on hold (see holdEndedPlans). */
export async function cancelPlan(
  storeId: string,
  by: string,
  /** Runs in the same transaction as the cancel: the Kgosi CRM's audit entry. */
  alsoWrite?: (tx: Prisma.TransactionClient, before: StoreSubscription) => Promise<void>,
): Promise<CancelResult> {
  const sub = await prisma.storeSubscription.findUnique({ where: { storeId } });
  if (!sub) return { ok: false, reason: "no_plan" };
  if (sub.status === "cancelled") return { ok: true, payfastCancelled: null };
  let payfastCancelled: boolean | null = null;
  if (sub.payfastToken) {
    const creds = platformMerchant();
    payfastCancelled = creds ? await payfastCancel(creds, sub.payfastToken) : false;
  }
  const cancelledAt = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.storeSubscription.update({
      where: { storeId },
      // PayFast didn't confirm the stop: FH-done-pending promises the email
      // once it does, so it waits for PayFast's verified cancel notice. A cancel
      // drops a waiting plan change.
      data: { status: "cancelled", cancelledAt, cancelledBy: by, nextPlan: null, nextPlanFrom: null, payfastCancelPendingAt: payfastCancelled === false ? cancelledAt : null },
    });
    if (alsoWrite) await alsoWrite(tx, sub);
    return row;
  });
  // Drop the reminder that hasn't gone out: there's nothing left to remind about.
  await prisma.emailOutbox.deleteMany({ where: { storeId, kind: "trial_reminder", sentAt: null } });
  // The owner's own cancel: EM-plan-cancelled with a paid month running,
  // EM-plan-cancelled-trial during the free trial. A cancel by the Kgosi
  // team sends no email (approved 28 Dec).
  const kind = by.startsWith("kgosi:") ? null : cancelEmailKind(updated, cancelledAt);
  if (kind && payfastCancelled !== false) {
    try {
      await queuePlanCancelled(storeId, cancelledAt, kind.until, kind.kind);
    } catch {
      console.error(`billing: couldn't queue the cancel email for store ${storeId}`);
    }
  }
  return { ok: true, payfastCancelled };
}

/** Which cancel email an owner's cancel gets, and the day its store goes on
 *  hold: "paid" while a paid month runs, "trial" during the free trial with
 *  no paid month, "trial_unpaid" after the trial with nothing paid. Null with
 *  no card, or a paid month already over. */
export function cancelEmailKind(sub: EndFields, at: Date): { kind: "paid" | "trial" | "trial_unpaid"; until: Date } | null {
  const until = openUntil(sub, at);
  // After the trial with no payment through: on hold straight away (approved 29 Dec).
  if (!until) return sub.cardAddedAt && !sub.paidUntil ? { kind: "trial_unpaid", until: at } : null;
  if (sub.paidUntil && until.getTime() === sub.paidUntil.getTime()) return { kind: "paid", until };
  if (!sub.paidUntil && at.getTime() < trialEndsAt(sub).getTime()) return { kind: "trial", until };
  return null;
}

/** New plan for a new store, waiting for the card. The trial end is a first
 *  guess; restartTrialIfStale moves it forward if the card comes later. */
export function newSubscriptionData(plan: string, now = new Date()) {
  const p = getPlan(plan);
  return {
    plan: p.id,
    status: "pending_card" as const,
    amountCents: p.priceCents,
    trialEndsAt: new Date(now.getTime() + TRIAL_DAYS * DAY),
  };
}

/** How often the server checks for stores whose failed plan charge went
 *  unpaid for PLAN_FAIL_HOLD_DAYS. Dashboard and shop page loads check too. */
export const HOLD_CHECK_INTERVAL_MS = 15 * 60_000;
let holdTimer: ReturnType<typeof setInterval> | null = null;

/** Starts the unpaid-plan hold check in the server process, on its own
 *  interval, so holds never depend on email being set up. Never in tests. */
export function startHoldChecks(env: NodeJS.ProcessEnv = process.env): boolean {
  if (holdTimer || env.APP_ENV === "test" || env.NODE_ENV === "test" || env.VITEST) return false;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await holdUnpaidPlans();
    } catch (err) {
      console.error("billing: unpaid-plan hold skipped:", err instanceof Error ? err.name : "error");
    } finally {
      running = false;
    }
  };
  holdTimer = setInterval(tick, HOLD_CHECK_INTERVAL_MS);
  holdTimer.unref?.();
  void tick();
  return true;
}

export function stopHoldChecks(): void {
  if (holdTimer) clearInterval(holdTimer);
  holdTimer = null;
}
