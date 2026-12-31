// Kgosi subscription plans. One place for every price, limit and trial rule so
// the marketing site, sign-up, owner dashboard and Kgosi CRM always agree.
// Prices are whole rand amounts stored in cents. No VAT wording: Kgosi is not
// VAT-registered (decided 12 Dec 2026).

export type PlanId = "starter" | "middle" | "pro";

export interface Plan {
  id: PlanId;
  name: string;
  /** Monthly price in cents. */
  priceCents: number;
  /** Most products a store can list; null means no limit. */
  productLimit: number | null;
  photosPerProduct: number;
  /** Paid staff seats the plan allows on top of the owner; null means no limit. */
  maxStaff: number | null;
  blurb: string;
  features: string[];
  /** False while a plan is announced but not yet open for sign-up. */
  open: boolean;
}

export const TRIAL_DAYS = 14;
export const REFUND_DAYS = 30;
/** Kgosi's own retry timing for a failed plan charge: the "Next try" date shown
 *  to owners and staff is this many days after the last failed try. It is
 *  Kgosi's figure, not a rule PayFast publishes, and Kgosi itself doesn't
 *  charge again on that date (PayFast runs the subscription). */
export const PLAN_RETRY_DAYS = 3;
/** Each extra staff user, per month, in cents. */
export const STAFF_SEAT_CENTS = 6900;

export const PLANS: readonly Plan[] = [
  {
    id: "starter",
    name: "Starter",
    priceCents: 57500,
    productLimit: 150,
    photosPerProduct: 5,
    maxStaff: 0,
    blurb: "For one person running a small brand.",
    features: [
      "Up to 150 products",
      "5 photos per product",
      "Your logo, colours and a choice of 3 font pairings",
      "PayFast checkout into your own account",
      "Share buttons and Order on WhatsApp",
      "Flat delivery fee",
    ],
    open: true,
  },
  {
    id: "middle",
    name: "Middle",
    priceCents: 103500,
    productLimit: 500,
    photosPerProduct: 8,
    maxStaff: 2,
    blurb: "For a brand with a small team.",
    features: [
      "Up to 500 products",
      "8 photos per product",
      "Up to 2 staff users, R69 each a month",
      "Discount codes (coming soon)",
      "Abandoned cart reminders (coming soon)",
      "Everything in Starter",
    ],
    open: true,
  },
  {
    id: "pro",
    name: "Pro",
    priceCents: 172500,
    productLimit: null,
    photosPerProduct: 10,
    maxStaff: null,
    blurb: "For a busy store with a bigger team.",
    features: [
      "Unlimited products",
      "10 photos per product",
      "Staff users at R69 each a month",
      "Priority support",
      "Everything in Middle",
    ],
    open: false,
  },
];

export function getPlan(id: string | null | undefined): Plan {
  return PLANS.find((p) => p.id === id) ?? PLANS[0];
}

export function isPlanId(id: unknown): id is PlanId {
  return typeof id === "string" && PLANS.some((p) => p.id === id);
}

/** "R575", "R1,035", "R12.50": rand with comma thousands, cents only when needed. */
export function formatRand(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const rands = Math.floor(abs / 100);
  const rest = abs % 100;
  const whole = String(rands).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const text = rest === 0 ? `R${whole}` : `R${whole}.${String(rest).padStart(2, "0")}`;
  return negative ? `-${text}` : text;
}

/** Day the free trial ends, counted from the day the card is added. */
export function trialEndFrom(start: Date): Date {
  return new Date(start.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
}
