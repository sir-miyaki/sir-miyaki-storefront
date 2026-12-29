// The owner's cancel and refund steps on /dashboard/<slug>/billing (approved
// designs FH-start, FH-reason, FH-confirm, FH-done, FH-refund and
// FH-refund-sent, phone and computer, and the "Ask for a refund" box on
// FP-billing). Cancelling itself is cancelPlan in lib/billing.ts, unchanged:
// the store stays open to the end of the month paid for (or of the trial),
// then goes on hold, and is never deleted.
//
// A refund request is only recorded and acknowledged (EM-refund-asked). No
// money moves here: a Kgosi admin sends the refund later.
import { Prisma, type StoreSubscription } from "@prisma/client";
import { openUntil, trialEndsAt } from "@/lib/billing";
import { prisma } from "@/lib/db";
import { queueRefundAsked } from "@/lib/email/owner-emails";
import { dayMonth } from "@/lib/dashboard/plan-tab";
import { paymentMonth } from "@/lib/plan-documents";
import { formatRand, getPlan, REFUND_DAYS } from "@/lib/plans";

const DAY_MS = 86_400_000;

/** The steps, as ?step= on the billing page. */
export const FLOW_STEPS = ["start", "reason", "confirm", "done", "refund", "refund-sent"] as const;
export type FlowStep = (typeof FLOW_STEPS)[number];

export function parseStep(value: string | string[] | undefined): FlowStep | null {
  return typeof value === "string" && (FLOW_STEPS as readonly string[]).includes(value) ? (value as FlowStep) : null;
}

/** FH-reason's four answers, in the drawn order. */
export const CANCEL_REASONS = [
  ["price", "It costs too much"],
  ["sales", "I'm not selling enough yet"],
  ["broken", "Something didn't work"],
  ["other", "Another reason"],
] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number][0];

/** The longest "Anything else?" and "Why are you asking?" kept. */
export const NOTE_MAX = 1000;

export function cleanReason(value: unknown): CancelReason | null {
  return CANCEL_REASONS.some(([code]) => code === value) ? (value as CancelReason) : null;
}

export function cleanNote(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, NOTE_MAX) : "";
}

type FlowSub = Pick<StoreSubscription, "plan" | "status" | "cardAddedAt" | "trialEndsAt" | "createdAt" | "paidUntil">;

/** The day before `d` in South Africa: the last open day before a hold. */
const lastOpenDay = (d: Date) => dayMonth(new Date(d.getTime() - DAY_MS));

/** FH-confirm: the dialog's heading and its line. The trial's line is
 *  FH-confirm, the paid month's FH-confirm-paid (approved 29 Dec). A plan
 *  with nothing left to run (no card, or trial and paid month both over) is
 *  undrawn: today's billing wording stays as a stand-in. */
export function confirmText(sub: FlowSub, now = new Date()): { heading: string; line: string } {
  const heading = `Cancel your ${getPlan(sub.plan).name} plan?`;
  const until = openUntil(sub, now);
  if (!until) {
    return {
      heading,
      line: sub.cardAddedAt
        ? "Cancelling stops all future charges, and shoppers can no longer order from your store."
        : "No card is on file yet, so nothing has been charged. Cancelling ends the plan, and your store won't take orders.",
    };
  }
  const inTrial = sub.status !== "active" && until.getTime() === trialEndsAt(sub).getTime();
  if (inTrial) return { heading, line: `You're still in your free trial, so nothing will be charged. Your store goes on hold on ${dayMonth(until)}. Nothing is deleted.` };
  return { heading, line: `No more money is taken. Your store stays open until ${lastOpenDay(until)}, the end of the month you paid for, then goes on hold. Nothing is deleted.` };
}

/** The line under "Your plan is cancelled" on the last paid day (approved
 *  29 Dec, wording with no drawing of its own). */
export const ON_HOLD_NOW = "Your plan is cancelled, and your store is on hold now, because the month you paid for has ended.";

/** FH-done's green note under "Your plan is cancelled". `payfastPending`:
 *  PayFast didn't confirm the cancel straight away (FH-done-pending). */
export function doneText(sub: FlowSub, emailed: boolean, now = new Date(), payfastPending = false): string {
  const until = openUntil(sub, now);
  if (until && payfastPending) return `We’ve asked PayFast to stop your payments. Your store stays open until ${lastOpenDay(until)}, then goes on hold. We’ll email you once PayFast confirms.`;
  const mail = emailed ? " We emailed you a note of this." : "";
  if (until) return `Your store stays open until ${lastOpenDay(until)}, then goes on hold.${mail}`;
  if (sub.cardAddedAt && sub.paidUntil) return ON_HOLD_NOW;
  // Undrawn: no card, or the trial ended with nothing paid. Today's billing
  // wording stays as a stand-in.
  return sub.cardAddedAt
    ? `Your store no longer takes orders.${mail}`
    : `No card was added, so nothing was charged, and your store doesn't take orders.${mail}`;
}

/** The outbox kinds of the cancel emails: EM-plan-cancelled (an owner's
 *  cancel with a paid month running), EM-plan-cancelled-trial (an owner's
 *  cancel in the free trial) and EM-plan-cancelled-payfast (a verified
 *  PayFast notice). */
export const CANCEL_EMAIL_KINDS = ["plan_cancelled", "plan_cancelled_trial", "plan_cancelled_payfast"] as const;

/** Whether any cancel email was queued for this cancel (lib/billing.ts
 *  queues one through queuePlanCancelled), so FH-done can say so. */
export async function cancelEmailQueued(storeId: string, cancelledAt: Date | null): Promise<boolean> {
  if (!cancelledAt) return false;
  const at = cancelledAt.toISOString();
  const row = await prisma.emailOutbox.findFirst({
    where: { storeId, OR: CANCEL_EMAIL_KINDS.map((kind) => ({ kind, dedupeKey: { startsWith: `${kind}:${storeId}:${at}:` } })) },
    select: { id: true },
  });
  return row !== null;
}

/** FH-reason: kept for the Kgosi team. Saved when the owner presses
 *  Continue, whether or not they then cancel. */
export async function saveCancelReason(storeId: string, reason: CancelReason | null, note: string): Promise<void> {
  await prisma.storeSubscription.updateMany({
    where: { storeId, status: { not: "cancelled" } },
    data: { cancelReason: reason, cancelNote: note || null },
  });
}

export interface RefundOption {
  number: number;
  /** "R1,035 on 1 December". */
  label: string;
  /** "Middle plan, December". */
  detail: string;
}

/** The payments an owner may still ask a refund for: paid within the last
 *  30 days, not already asked for, and not already owed back by Kgosi.
 *  Newest first. */
export async function refundablePayments(storeId: string, now = new Date()): Promise<RefundOption[]> {
  const rows = await prisma.planPayment.findMany({
    where: { storeId, paidAt: { gte: new Date(now.getTime() - REFUND_DAYS * DAY_MS), lte: now }, refundDue: false, refundRequest: null },
    orderBy: [{ paidAt: "desc" }, { number: "desc" }],
    select: { number: true, plan: true, amountCents: true, paidAt: true, periodStart: true },
  });
  return rows.map((p) => ({
    number: p.number,
    label: `${formatRand(p.amountCents)} on ${dayMonth(p.paidAt)}`,
    detail: `${getPlan(p.plan).name} plan, ${paymentMonth(p.periodStart)}`,
  }));
}

export type RefundResult = { ok: true } | { ok: false; reason: "not_found" | "too_late" | "asked" };

/** FH-refund's "Send request": records the request and queues the owner's
 *  EM-refund-asked. Callers check that `owner` owns this store. */
export async function requestRefund(
  storeId: string,
  number: number,
  owner: { id: string; email: string; name: string },
  reason: string,
  now = new Date(),
): Promise<RefundResult> {
  if (!Number.isSafeInteger(number) || number < 1) return { ok: false, reason: "not_found" };
  const payment = await prisma.planPayment.findFirst({ where: { storeId, number }, select: { id: true, paidAt: true, refundDue: true } });
  if (!payment) return { ok: false, reason: "not_found" };
  if (payment.paidAt.getTime() < now.getTime() - REFUND_DAYS * DAY_MS) return { ok: false, reason: "too_late" };
  if (payment.refundDue) return { ok: false, reason: "asked" };
  try {
    await prisma.planRefundRequest.create({ data: { storeId, paymentId: payment.id, requestedBy: owner.id, reason: cleanNote(reason) } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { ok: false, reason: "asked" };
    throw err;
  }
  try {
    await queueRefundAsked(storeId, number, { email: owner.email, name: owner.name });
  } catch {
    // The request is recorded; the Kgosi team still sees it without the email.
    console.error(`billing: couldn't queue the refund email for store ${storeId}`);
  }
  return { ok: true };
}
