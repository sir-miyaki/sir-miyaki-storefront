// Motion graphics that explain the pricing page's words: the free trial,
// monthly billing and refunds. Every fact comes from lib/plans.ts and the
// words already on /pricing and /refunds; nothing here adds a new term.
import { PLANS, REFUND_DAYS, TRIAL_DAYS, formatRand } from "@/lib/plans";
import { Strip, Timeline, type StripCell } from "./Timeline";

const starter = PLANS[0];
const firstCharge = TRIAL_DAYS + 1;

/** Day 1 to the first charge day, the charge day picked out. */
export function trialCells(): StripCell[] {
  return Array.from({ length: firstCharge }, (_, i) => ({
    label: String(i + 1),
    accent: i + 1 === firstCharge,
  }));
}

export function TrialExplainer() {
  return (
    <Timeline
      label="How the free trial works"
      lead={
        <Strip cells={trialCells()} from={`Day 1: free`} to={`Day ${firstCharge}: first charge`} />
      }
      steps={[
        {
          marker: "Day 1",
          title: "Sign up",
          text: "You add a card through PayFast, on PayFast's own page. Nothing is charged.",
        },
        {
          marker: `Days 1 to ${TRIAL_DAYS}`,
          title: "Free trial",
          text: "Cancel any time in the trial from your dashboard, with one button, and pay nothing.",
        },
        {
          marker: "Reminder",
          title: "We email you",
          text: "A reminder at least 7 days before your first charge.",
        },
        {
          marker: `Day ${firstCharge}`,
          title: "Your plan starts",
          text: `${starter.name} is ${formatRand(starter.priceCents)} a month, unless you cancelled before day ${firstCharge}.`,
        },
      ]}
    />
  );
}

export function BillingExplainer() {
  return (
    <Timeline
      label="How billing works"
      steps={[
        {
          marker: `Day ${firstCharge}`,
          title: "First charge",
          text: "Your plan's monthly price, once the free trial ends.",
        },
        {
          marker: "Every month",
          title: "Same flat price",
          text: "Every plan is billed monthly. Kgosi takes no cut of your sales.",
        },
        {
          marker: "Yearly",
          title: "Coming soon",
          text: "Pay yearly: coming soon.",
        },
      ]}
    />
  );
}

export function RefundExplainer() {
  return (
    <Timeline
      label="How refunds work"
      steps={[
        {
          marker: "Charge day",
          title: "A charge",
          text: "A subscription charge for your plan or staff users.",
        },
        {
          marker: `Within ${REFUND_DAYS} days`,
          title: "Not happy? Ask",
          text: "Email us from the address on your Kgosi account and tell us which charge.",
        },
        {
          marker: "Refunded",
          title: "We refund that charge",
          text: `Charges made more than ${REFUND_DAYS} days ago aren't covered.`,
        },
      ]}
    />
  );
}
