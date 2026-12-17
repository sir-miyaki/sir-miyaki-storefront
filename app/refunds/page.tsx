// Kgosi refund policy, route /refunds, laid out as the original shop's policy
// page (masthead, rows, "Last updated" line). Covers Kgosi's own
// subscriptions only; what shoppers buy from a store is between the shopper
// and that store.
import type { Metadata } from "next";
import { PageHead } from "@/app/_components/PageHead";
import { CONTACT_EMAIL, MarketingShell } from "@/components/marketing/MarketingShell";
import {
  PolicyColumn,
  PolicyRows,
  SMALL_PRINT_STYLE,
  TEXT_LINK_STYLE,
} from "@/components/marketing/Sections";
import { REFUND_DAYS, TRIAL_DAYS } from "@/lib/plans";

export const metadata: Metadata = { title: "Refund policy · Kgosi" };

const mail = (
  <a href={`mailto:${CONTACT_EMAIL}`} style={TEXT_LINK_STYLE}>
    {CONTACT_EMAIL}
  </a>
);

export default function RefundsPage() {
  return (
    <MarketingShell>
      <PageHead
        kicker="Policy"
        title="Refund policy"
        sub={`If you're not happy with Kgosi within ${REFUND_DAYS} days of a subscription charge, ask and we refund that charge.`}
      />
      <PolicyColumn>
        <PolicyRows
          rows={[
            {
              title: "Your Kgosi subscription",
              body: (
                <p>
                  This policy covers what you pay Kgosi for your plan and any staff users. You can
                  ask for a refund of any subscription charge within {REFUND_DAYS} days of the day
                  it was charged.
                </p>
              ),
            },
            {
              title: "During the free trial",
              body: (
                <ul>
                  <li>
                    Nothing is charged during the {TRIAL_DAYS}-day free trial, so there is nothing
                    to refund.
                  </li>
                  <li>
                    You can cancel any time in the trial from your dashboard, with one button. If
                    you cancel before day {TRIAL_DAYS + 1}, you won&apos;t be charged at all.
                  </li>
                  <li>
                    We email you the trial terms when you sign up, and a reminder at least 7 days
                    before your first charge.
                  </li>
                </ul>
              ),
            },
            {
              title: "How to ask for a refund",
              body: (
                <p>
                  Email {mail} from the email address on your Kgosi account, so we know the request
                  is yours. Tell us which charge you&apos;d like refunded.
                </p>
              ),
            },
            {
              title: "What this policy doesn't cover",
              body: (
                <ul>
                  <li>Subscription charges made more than {REFUND_DAYS} days ago.</li>
                  <li>
                    Things shoppers buy from a store on Kgosi. Those purchases are between the
                    shopper and that store, and each store sets its own returns policy. If you
                    bought something from a store, contact the store.
                  </li>
                </ul>
              ),
            },
            {
              title: "Questions",
              body: <p>Write to us at {mail}.</p>,
            },
          ]}
        />
        <p style={SMALL_PRINT_STYLE}>Last updated 12 December 2026</p>
      </PolicyColumn>
    </MarketingShell>
  );
}
