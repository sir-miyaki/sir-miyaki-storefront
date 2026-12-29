// The owner's own plan change (designs FG-plan, FG-pick, FG-confirm, FG-done
// and the email EM-plan-changed, approved 28 Dec 2026). Pure: works out what
// each screen and the email say from the store's plan; no database, so the
// pages' client parts can use it too.
//
// The change never happens at once: the drawings move the plan "from 31
// December when your trial ends" and the email says "You keep Middle until
// then". So the new plan takes effect on the day of the next payment, and only
// becomes the store's plan once PayFast's verified notice for that payment
// arrives (lib/shop/itn.ts).
import type { StoreSubscription } from "@prisma/client";
import { formatRand, getPlan, isPlanId, PLANS, STAFF_SEAT_CENTS, type Plan, type PlanId } from "@/lib/plans";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_MS = 86_400_000;
const TRIAL_DAYS_MS = 14 * DAY_MS;

/** "31 December": a South African day with no year. */
export function sastDayMonth(d: Date): string {
  const t = new Date(d.getTime() + 2 * 3_600_000);
  return `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`;
}

export type ChangeSub = Pick<
  StoreSubscription,
  "plan" | "status" | "amountCents" | "trialEndsAt" | "createdAt" | "paidUntil" | "cardAddedAt" | "complimentary" | "payfastToken" | "nextPlan" | "nextPlanFrom"
>;

/** The plan whose limits apply now. A move down takes effect by date, on its
 *  first day. A move up never does: its bigger limits only come once PayFast's
 *  verified notice at the new price makes it the store's plan (chargeSucceeded
 *  in lib/billing.ts), so a failed or missing payment keeps the old limits. */
export function planInForce(
  sub: { plan: string; nextPlan?: string | null; nextPlanFrom?: Date | null } | null | undefined,
  now = new Date(),
): Plan {
  if (!sub) return getPlan(null);
  const current = getPlan(sub.plan);
  if (!sub.nextPlan || !isPlanId(sub.nextPlan) || !sub.nextPlanFrom || sub.nextPlanFrom.getTime() > now.getTime()) return current;
  const next = getPlan(sub.nextPlan);
  return next.priceCents < current.priceCents ? next : current;
}

/** The day of the next payment: the new plan's first day. */
export function nextPaymentDay(sub: Pick<StoreSubscription, "status" | "trialEndsAt" | "createdAt" | "paidUntil">): Date {
  const trialEnd = sub.trialEndsAt ?? new Date(sub.createdAt.getTime() + TRIAL_DAYS_MS);
  if (sub.status === "trialing" || !sub.paidUntil) return trialEnd;
  return sub.paidUntil;
}

/** Whether this plan can be changed by its owner here: a free trial with the
 *  card on file, or a plan being paid, with PayFast's subscription to update.
 *  Plans waiting for a card, cancelled or covered by Kgosi can't. */
export function canChangePlan(sub: ChangeSub | null): sub is ChangeSub {
  if (!sub || sub.complimentary || !sub.payfastToken) return false;
  if (sub.status === "active") return true;
  return sub.status === "trialing" && sub.cardAddedAt !== null;
}

/** FG-plan's card. */
export function fgPlanCard(sub: ChangeSub, staffCount: number) {
  const plan = getPlan(sub.plan);
  const next = nextPaymentDay(sub);
  const trial = sub.status === "trialing";
  const price = formatRand(sub.amountCents);
  // FG-plan-waiting: a change waits for its day or its payment.
  const waiting = sub.nextPlan && isPlanId(sub.nextPlan) ? getPlan(sub.nextPlan) : null;
  const from = sub.nextPlanFrom ?? next;
  return {
    heading: `${plan.name} plan`,
    /** FG-plan-waiting's note, drawn while a change waits. */
    waiting: waiting
      ? {
          title: `Moving to ${waiting.name} on ${sastDayMonth(from)}`,
          text: `${waiting.name} is ${formatRand(waiting.priceCents)} a month. Until then you keep everything in ${plan.name}.`,
          keep: `Keep ${plan.name} instead`,
        }
      : null,
    line: trial
      ? `Free trial until ${sastDayMonth(new Date(next.getTime() - DAY_MS))}. Then ${price} a month, charged on PayFast.`
      : `${price} a month, charged on PayFast.`,
    rows: [
      { label: "Next charge", value: waiting ? `${formatRand(waiting.priceCents)} on ${sastDayMonth(from)}, for ${waiting.name}` : `${price} on ${sastDayMonth(next)}` },
      { label: "Card", value: "Kept by PayFast" },
      { label: "Extra staff", value: `${staffCount === 0 ? "None" : String(staffCount)} · ${formatRand(STAFF_SEAT_CENTS)} a month each` },
    ],
    /** FG-plan's Receipts card, drawn for the free trial only. */
    receipts: trial ? `No charges yet. Your first receipt arrives by email on ${sastDayMonth(next)}.` : null,
  };
}

export interface PickOption {
  id: PlanId;
  name: string;
  price: string;
  note: string | null;
  open: boolean;
  current: boolean;
}

/** FG-pick's plans, in order. */
export function pickOptions(sub: Pick<StoreSubscription, "plan">): PickOption[] {
  return PLANS.map((p) => ({
    id: p.id,
    name: p.name,
    price: `${formatRand(p.priceCents)} a month`,
    note: !p.open ? "Coming soon." : p.id === sub.plan ? "Your plan now." : p.id === "starter" ? "Fewer products and no extra staff." : null,
    open: p.open,
    current: p.id === sub.plan,
  }));
}

/** The plan FG-pick has ticked first: the first open plan that isn't the
 *  store's own (the design ticks Starter for a store on Middle). */
export function firstPick(sub: Pick<StoreSubscription, "plan">): PlanId {
  return (PLANS.find((p) => p.open && p.id !== sub.plan) ?? getPlan(sub.plan)).id;
}

/** A plan the owner may move to from FG-pick: an open plan that is neither
 *  the store's own nor the one it is already moving to. Taking a waiting
 *  change back has no approved screen yet, so the store's own plan can't be
 *  picked. */
export function pickAllowed(sub: Pick<StoreSubscription, "plan" | "nextPlan">, target: unknown): target is PlanId {
  return isPlanId(target) && getPlan(target).open && target !== sub.plan && target !== sub.nextPlan;
}

/** FG-confirm's dialog. */
export function confirmText(sub: ChangeSub, target: PlanId) {
  const to = getPlan(target);
  const from = getPlan(sub.plan);
  const day = sastDayMonth(nextPaymentDay(sub));
  const when = sub.status === "trialing" ? `from ${day} when your trial ends` : `from ${day}`;
  const smaller = (to.productLimit ?? Infinity) < (from.productLimit ?? Infinity);
  return {
    title: `Move to ${to.name}?`,
    body: `${to.name} is ${formatRand(to.priceCents)} a month, ${when}. Your store, products and orders stay as they are.`,
    lose: smaller ? { heading: "You'll lose 1 thing", text: `${to.name} has a smaller product limit than ${from.name}. Products over the limit are hidden, not deleted.` } : null,
    move: `Move to ${to.name}`,
    keep: `Keep ${from.name}`,
    /** FG-confirm-error's alert, shown when PayFast refuses or the change fails. */
    error: { heading: "PayFast didn’t accept the change", text: `You’re still on ${from.name}. Try again in a few minutes.` },
  };
}

/** FG-done's note and card. */
export function doneText(sub: ChangeSub & { nextPlan: string }) {
  const to = getPlan(sub.nextPlan);
  const next = nextPaymentDay(sub);
  const price = formatRand(to.priceCents);
  return {
    banner: `You're on ${to.name} from ${sastDayMonth(sub.nextPlanFrom ?? next)}`,
    note: "We emailed you a note of the change.",
    heading: `${to.name} plan`,
    line:
      sub.status === "trialing"
        ? `Free trial until ${sastDayMonth(new Date(next.getTime() - DAY_MS))}. Then ${price} a month, charged on PayFast.`
        : `${price} a month, charged on PayFast.`,
  };
}

/** EM-plan-changed's words. */
export function planChangedEmail(opts: { storeName: string; ownerName: string; from: PlanId; to: PlanId; changedAt: Date; startsOn: Date }) {
  const from = getPlan(opts.from);
  const to = getPlan(opts.to);
  const starts = sastDayMonth(opts.startsOn);
  const lastDay = sastDayMonth(new Date(opts.startsOn.getTime() - DAY_MS));
  return {
    subject: `Your Kgosi plan changes to ${to.name} on ${starts}`,
    kicker: "Kgosi · Plan changed",
    heading: `You’re on ${to.name} from ${starts}.`,
    paragraph: `You changed ${opts.storeName} from the ${from.name} plan to ${to.name} on ${sastDayMonth(opts.changedAt)}. You keep ${from.name} until then.`,
    rows: [
      { label: `Until ${lastDay}: ${from.name}`, value: `${formatRand(from.priceCents)} a month` },
      { label: `From ${starts}: ${to.name}`, value: `${formatRand(to.priceCents)} a month` },
    ],
    button: "See your plan",
    footer: "You keep 100% of your sales. Kgosi only charges for your plan. You're getting this because you have a store on Kgosi.",
  };
}
