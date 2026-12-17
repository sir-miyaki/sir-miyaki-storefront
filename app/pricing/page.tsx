// Kgosi pricing page, route /pricing, laid out as the original shop's pages:
// the page masthead, plan tiles in the about page's pillar style, then the
// policy page's rows for the trial, staff users, billing and refunds. The
// trial, billing and refund rows open with a motion graphic of the same words
// (components/explainers). Every price, limit and trial number comes from
// lib/plans.ts.
import Link from "next/link";
import type { Metadata } from "next";
import { PageHead } from "@/app/_components/PageHead";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import { PlanTiles } from "@/components/marketing/PlanTiles";
import {
  BODY_STYLE,
  PolicyColumn,
  PolicyRows,
  SECTION_STYLE,
  TEXT_LINK_STYLE,
} from "@/components/marketing/Sections";
import { BillingExplainer, RefundExplainer, TrialExplainer } from "@/components/explainers";
import { PLANS, REFUND_DAYS, STAFF_SEAT_CENTS, TRIAL_DAYS, formatRand } from "@/lib/plans";

export const metadata: Metadata = { title: "Pricing · Kgosi" };

function staffLine(): string {
  const parts = PLANS.map((plan) => {
    if (plan.maxStaff === 0) return `${plan.name} is for the owner on their own`;
    if (plan.maxStaff === null) return `${plan.name} takes as many as you need`;
    return `${plan.name} takes up to ${plan.maxStaff}`;
  });
  return `${parts.join(", ")}.`;
}

export default function PricingPage() {
  const seat = formatRand(STAFF_SEAT_CENTS);
  return (
    <MarketingShell>
      <PageHead
        kicker="Pricing"
        title="One price. No cut."
        sub={`Pick a plan and pay one flat price a month. Every plan starts with a ${TRIAL_DAYS}-day free trial, and you keep 100% of what you sell.`}
      />

      <section aria-label="Plans" style={{ ...SECTION_STYLE, maxWidth: 1100, margin: "0 auto" }}>
        <PlanTiles detailed />
        <p style={{ ...BODY_STYLE, fontSize: 13, marginTop: 24 }}>
          Kgosi never takes a cut of your sales. PayFast&apos;s own fees on each payment still
          apply, as they would on any store.
        </p>
      </section>

      <PolicyColumn label="Plan details">
        <PolicyRows
          rows={[
            {
              title: "How the free trial works",
              body: (
                <>
                  <TrialExplainer />
                  <ul>
                    <li>Every plan comes with a {TRIAL_DAYS}-day free trial.</li>
                    <li>
                      You add a card through PayFast when you sign up. Nothing is charged during the
                      trial.
                    </li>
                    <li>
                      Your plan starts charging on day {TRIAL_DAYS + 1}, unless you cancel before
                      then.
                    </li>
                    <li>
                      You can cancel any time in the trial from your dashboard, with one button.
                    </li>
                    <li>
                      We email you the trial terms when you sign up, and a reminder at least 7 days
                      before your first charge.
                    </li>
                    <li>
                      Kgosi takes no cut of your sales, in the trial or after. You keep 100% of what
                      you sell.
                    </li>
                  </ul>
                </>
              ),
            },
            {
              title: "Staff users",
              body: (
                <p>
                  Need help running the store? Add staff users for <strong>{seat}</strong> each a
                  month. {staffLine()}
                </p>
              ),
            },
            {
              title: "Yearly billing",
              body: (
                <>
                  <BillingExplainer />
                  <p>Pay yearly: coming soon. For now, every plan is billed monthly.</p>
                </>
              ),
            },
            {
              title: "Refunds",
              body: (
                <>
                  <RefundExplainer />
                  <p>
                    If you&apos;re not happy within {REFUND_DAYS} days of a charge, ask and we
                    refund that charge.{" "}
                    <Link href="/refunds" style={TEXT_LINK_STYLE}>
                      Read the refund policy
                    </Link>
                  </p>
                </>
              ),
            },
          ]}
        />
      </PolicyColumn>
    </MarketingShell>
  );
}
