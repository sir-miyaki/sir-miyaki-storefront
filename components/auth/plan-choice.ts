// Which plan a sign-up is for, and the one-line trial summary. Plans that
// aren't open yet (plan.open === false) can't be chosen: they fall back to the
// first open plan, and the page says so.
import { PLANS, TRIAL_DAYS, formatRand, type Plan } from "@/lib/plans";

export interface PlanChoice {
  plan: Plan;
  /** The plan that was asked for but isn't open yet, if any. */
  notOpen: Plan | null;
}

const DEFAULT_PLAN: Plan = PLANS.find((p) => p.open) ?? PLANS[0];

export function choosePlan(raw: string | null | undefined): PlanChoice {
  const asked = PLANS.find((p) => p.id === raw);
  if (asked && asked.open) return { plan: asked, notOpen: null };
  return { plan: DEFAULT_PLAN, notOpen: asked ?? null };
}

export function trialSummary(plan: Plan): string {
  return `${TRIAL_DAYS} days free. You add a card next, and you're charged ${formatRand(plan.priceCents)} a month from day ${TRIAL_DAYS + 1} unless you cancel. Cancel any time.`;
}

/** First value of a search param that may repeat. */
export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
