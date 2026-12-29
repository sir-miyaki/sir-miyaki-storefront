// What the owner's Plan tab shows (designs FP-empty, FP-billing, FP-loading,
// FP-sent, FP-error, phone and computer), worked out from the store's plan
// and its payments. Pure: the page reads the database and passes rows in.
import type { StoreSubscription } from "@prisma/client";
import type { SettingsTab } from "@/components/platform/SettingsTabs";
import { failHoldDay, firstFailedTry, trialEndsAt } from "@/lib/billing";
import { formatRand, getPlan } from "@/lib/plans";
import { payfastHost, type PayfastMode } from "@/lib/payfast";
import { docDate, longDate, paymentMonth, planDocFiles, planDocNumbers } from "@/lib/plan-documents";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_MS = 86_400_000;
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** PayFast tries a failed plan charge again 3 days after the first try. */
export const PLAN_RETRY_DAYS = 3;

/** "30 December": a South African day with no year (FP-empty). */
export function dayMonth(d: Date): string {
  const t = new Date(d.getTime() + 2 * 3_600_000);
  return `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`;
}

/** The Settings tabs. Store details, Payments, Delivery and Security have
 *  their own pages (step 4), and the ones with no page yet (Discounts, Staff)
 *  are left out (decided 23 Dec 2026; listed under "Temporary links" in the
 *  build plan). */
export function settingsTabs(slug: string): SettingsTab[] {
  const old = `/dashboard/${slug}/settings`;
  return [
    { label: "Store details", href: `${old}/details` },
    { label: "Look", href: `/dashboard/${slug}/settings/look` },
    { label: "Payments", href: `/dashboard/${slug}/settings/payments` },
    { label: "Delivery", href: `${old}/delivery` },
    { label: "Plan", href: `/dashboard/${slug}/settings/plan` },
    { label: "Security", href: `/dashboard/${slug}/settings/security` },
  ];
}

/** Today's billing page, where the plan is shown and cancelled, for plans
 *  the Plan tab has no approved screen for, and FG-plan's "Cancel plan" until
 *  the FH-* cancel screens are built. */
export const billingHref = (slug: string) => `/dashboard/${slug}/billing`;

/** Where the Plan tab's "Change plan" goes: FG-plan, the start of the
 *  approved change flow (FG-plan, FG-pick, FG-confirm, FG-done). */
export const changePlanHref = (slug: string) => `/dashboard/${slug}/settings/plan/change`;

/** Where "Update card on PayFast" goes (OS-plan-failed, approved 28 Dec).
 *  In live mode: PayFast's hosted update-card page for the plan's token, as
 *  the PayFast PHP SDK's createCardUpdateLink builds it, coming back to the
 *  Plan tab. PayFast's sandbox has no such page, and with PayFast off or no
 *  token there is nothing to update, so those go to today's billing page. */
export function updateCardHref(slug: string, token: string | null, mode: PayfastMode, site: string): string {
  // Approved 28 Dec 21:19: PayFast's update-card page for live stores, and
  // the Plan page in the sandbox (PayFast refuses that page in sandbox).
  const plan = `/dashboard/${slug}/settings/plan`;
  if (mode !== "live" || !token || !/^[A-Za-z0-9-]{1,64}$/.test(token)) return plan;
  const back = `${site.replace(/\/+$/, "")}/dashboard/${slug}/settings/plan`;
  return `${payfastHost("live")}/eng/recurring/update/${encodeURIComponent(token)}?return=${encodeURIComponent(back)}`;
}

export type PlanSub = Pick<StoreSubscription, "plan" | "status" | "amountCents" | "trialEndsAt" | "createdAt" | "paidUntil" | "cardAddedAt" | "complimentary">;

export interface PlanSummary {
  /** "Free trial" or "Middle plan". */
  heading: string;
  rows: { label: string; value: string; mono?: boolean }[];
  trial: boolean;
}

/** Whether the Plan tab has an approved screen for this plan: a free trial
 *  with the card on file (FP-empty) or a plan being paid (FP-billing). Any
 *  other plan (waiting for a card, cancelled, covered by Kgosi) uses today's
 *  billing page until its screen is designed and built. */
export function planTabShows(sub: PlanSub | null): sub is PlanSub {
  if (!sub || sub.complimentary) return false;
  if (sub.status === "active") return true;
  return sub.status === "trialing" && sub.cardAddedAt !== null;
}

/** The plan card at the top of the tab. */
export function planSummary(sub: PlanSub): PlanSummary {
  const plan = getPlan(sub.plan);
  if (sub.status === "trialing") {
    const firstPayment = trialEndsAt(sub);
    return {
      heading: "Free trial",
      trial: true,
      rows: [
        { label: "Plan after the trial", value: `${plan.name}, ${formatRand(sub.amountCents)} a month` },
        { label: "Trial ends", value: dayMonth(new Date(firstPayment.getTime() - DAY_MS)) },
        { label: "First payment", value: dayMonth(firstPayment) },
        { label: "Card", value: "Kept by PayFast" },
      ],
    };
  }
  // FP-paying-empty: a paying plan with no payment recorded yet.
  if (!sub.paidUntil) {
    return {
      heading: `${plan.name} plan`,
      trial: false,
      rows: [
        { label: "Amount", value: `${formatRand(sub.amountCents)} a month` },
        { label: "First payment", value: `${dayMonth(trialEndsAt(sub))}, waiting for PayFast to confirm` },
        { label: "Card", value: "Kept by PayFast" },
      ],
    };
  }
  return {
    heading: `${plan.name} plan`,
    trial: false,
    rows: [
      { label: "Amount", value: `${formatRand(sub.amountCents)} a month`, mono: true },
      { label: "Next payment", value: sub.paidUntil ? longDate(sub.paidUntil) : longDate(trialEndsAt(sub)) },
      { label: "Card", value: "Kept by PayFast" },
    ],
  };
}

export interface PaymentRow {
  number: number;
  date: string;
  /** "Middle plan, December". */
  what: string;
  amount: string;
  invoice: string;
  receipt: string;
}

export function paymentRows(
  payments: { number: number; plan: string; amountCents: number; periodStart: Date; paidAt: Date }[],
): PaymentRow[] {
  return payments.map((p) => ({
    number: p.number,
    date: docDate(p.paidAt),
    what: `${getPlan(p.plan).name} plan, ${paymentMonth(p.periodStart)}`,
    amount: formatRand(p.amountCents),
    ...planDocNumbers(p.number),
  }));
}

/** The document the drawer shows: ?doc=KGB-0042 or KGR-0042, as written on
 *  the documents only. */
export function parseDocParam(value: string | string[] | undefined): { kind: "invoice" | "receipt"; number: number } | null {
  if (typeof value !== "string") return null;
  const m = /^KG([BR])-(\d{4,9})$/.exec(value);
  if (!m) return null;
  const number = Number(m[2]);
  const names = planDocNumbers(number);
  const kind = m[1] === "B" ? "invoice" : "receipt";
  return value === names[kind] ? { kind, number } : null;
}

/** The drawer's heading and its PDF: "KGB-0042 · Middle plan, December",
 *  "From Kgosi to Amahle · 01 Dec 2026" (FP-billing). */
export function drawerText(
  slug: string,
  doc: { kind: "invoice" | "receipt"; number: number },
  payment: { plan: string; periodStart: Date; paidAt: Date },
  ownerName: string,
) {
  const number = planDocNumbers(doc.number)[doc.kind];
  return {
    title: `${number} · ${getPlan(payment.plan).name} plan, ${paymentMonth(payment.periodStart)}`,
    subtitle: `From Kgosi to ${ownerName} · ${docDate(payment.paidAt)}`,
    pdfHref: `/dashboard/${slug}/plan/${planDocFiles(doc.number)[doc.kind]}`,
  };
}

/** "31 Dec": a South African day, short month, no year (OS-plan-failed rows). */
export function dayShort(d: Date): string {
  const t = new Date(d.getTime() + 2 * 3_600_000);
  return `${t.getUTCDate()} ${SHORT[t.getUTCMonth()]}`;
}

export type FailedSub = PlanSub & Pick<StoreSubscription, "chargeFailedAt">;

export interface PlanFailed {
  title: string;
  text: string;
  heading: string;
  rows: { label: string; value: string; mono?: boolean }[];
  holdLine: string;
}

/** OS-plan-failed: a plan charge failed and is still unpaid, and the store
 *  hasn't reached its hold day. Null for every other plan. */
export function planFailed(sub: FailedSub, now = new Date()): PlanFailed | null {
  const first = firstFailedTry(sub, now);
  const hold = failHoldDay(sub, now);
  if (!first || !hold || hold.getTime() <= now.getTime()) return null;
  const next = new Date(first.getTime() + PLAN_RETRY_DAYS * DAY_MS);
  const amount = formatRand(sub.amountCents);
  return {
    title: `Your ${amount} plan payment didn't go through`,
    text: `PayFast tried your card on ${dayMonth(first)}. It tries again on ${dayMonth(next)}, and your store stays open until then. If your card has changed, update it on PayFast first.`,
    heading: `${getPlan(sub.plan).name} plan`,
    rows: [
      { label: "Amount", value: `${amount} a month`, mono: true },
      { label: "Last try", value: `${dayShort(first)} · Didn’t go through` },
      { label: "Next try", value: dayShort(next) },
      { label: "Card", value: "Kept by PayFast" },
    ],
    holdLine: `If the payment still fails on ${dayMonth(hold)}, your store goes on hold. Nothing is deleted, and it opens again as soon as you pay.`,
  };
}
