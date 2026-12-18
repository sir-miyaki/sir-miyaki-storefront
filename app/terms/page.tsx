// Kgosi terms, route /terms, laid out as the original shop's policy page
// (masthead, rows, "Last updated" line), the same layout as /refunds. They
// cover how Kgosi works for store owners (plans, the free trial, billing,
// cancelling, refunds, their sales) and what a store on Kgosi means for
// shoppers. Prices, trial and refund days come from lib/plans, so this page
// always agrees with the pricing page. The old shop's /policy/terms address
// redirects here (lib/routes LEGACY_LEGAL_PAGES).
import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/app/_components/PageHead";
import { CONTACT_EMAIL, MarketingShell } from "@/components/marketing/MarketingShell";
import {
  PolicyColumn,
  PolicyRows,
  SMALL_PRINT_STYLE,
  TEXT_LINK_STYLE,
} from "@/components/marketing/Sections";
import { PRIVACY_HREF } from "@/lib/legal";
import { PLANS, REFUND_DAYS, STAFF_SEAT_CENTS, TRIAL_DAYS, formatRand } from "@/lib/plans";

export const metadata: Metadata = { title: "Terms · Kgosi" };

const TERMS_UPDATED = "17 December 2026";

const mail = (
  <a href={`mailto:${CONTACT_EMAIL}`} style={TEXT_LINK_STYLE}>
    {CONTACT_EMAIL}
  </a>
);

/** The plans open for sign-up today (Pro is announced but not open yet). */
const OPEN_PLANS = PLANS.filter((p) => p.open);

export default function TermsPage() {
  return (
    <MarketingShell>
      <PageHead
        kicker="Legal"
        title="Terms"
        sub="How Kgosi works for the brands that run their stores on it, and for the people who shop there."
      />
      <PolicyColumn>
        <PolicyRows
          rows={[
            {
              title: "Who we are",
              body: (
                <p>
                  Kgosi is a sole proprietorship of Tshepo Seleke, based in Gauteng, South Africa.
                  Kgosi gives brands their own online store at kgosi.shop, with a dashboard to run
                  it. In these terms, &quot;we&quot; means Kgosi and &quot;you&quot; means the
                  store owner who signs up. Questions go to {mail}.
                </p>
              ),
            },
            {
              title: "Plans",
              body: (
                <ul>
                  {OPEN_PLANS.map((p) => (
                    <li key={p.id}>
                      {p.name}: {formatRand(p.priceCents)} a month.
                    </li>
                  ))}
                  <li>
                    Extra staff users, where your plan allows them, are{" "}
                    {formatRand(STAFF_SEAT_CENTS)} each a month.
                  </li>
                  <li>
                    What each plan includes is on our{" "}
                    <Link href="/pricing" style={TEXT_LINK_STYLE}>
                      pricing page
                    </Link>
                    .
                  </li>
                </ul>
              ),
            },
            {
              title: "Free trial and billing",
              body: (
                <ul>
                  <li>Every new store starts with a free {TRIAL_DAYS}-day trial.</li>
                  <li>
                    When you sign up you add a card on PayFast&apos;s own secure page. Kgosi never
                    sees or keeps your card number.
                  </li>
                  <li>
                    Nothing is charged during the trial. From day {TRIAL_DAYS + 1}, your plan is
                    charged to that card each month unless you cancel before then.
                  </li>
                  <li>
                    We email you a reminder at least 7 days before your first charge.
                  </li>
                  <li>
                    If we change the price of your plan, we email you before the new price applies,
                    and you can cancel before it does.
                  </li>
                </ul>
              ),
            },
            {
              title: "Cancelling",
              body: (
                <ul>
                  <li>You can cancel any time from your dashboard, with one button.</li>
                  <li>
                    If you cancel during the trial, you aren&apos;t charged at all.
                  </li>
                  <li>
                    If you cancel a paid plan, your store stays open until the end of the month you
                    paid for, then goes on hold. A store on hold is not deleted: you can come back
                    to it, or ask us to delete it.
                  </li>
                </ul>
              ),
            },
            {
              title: "Refunds",
              body: (
                <p>
                  You can ask for a refund of any subscription charge within {REFUND_DAYS} days of
                  the day it was charged. Our{" "}
                  <Link href="/refunds" style={TEXT_LINK_STYLE}>
                    refund policy
                  </Link>{" "}
                  explains how.
                </p>
              ),
            },
            {
              title: "Your sales are yours",
              body: (
                <ul>
                  <li>
                    You keep 100% of your sales. Kgosi takes no cut: you pay only your plan.
                  </li>
                  <li>
                    Shoppers pay your store through your own PayFast account, so the money goes to
                    you. PayFast&apos;s own fees and terms apply to those payments.
                  </li>
                </ul>
              ),
            },
            {
              title: "Your store and what you sell",
              body: (
                <ul>
                  <li>
                    You are the seller. You are responsible for your products, prices, stock,
                    delivery, returns and for answering your shoppers, and for following the
                    Consumer Protection Act and other laws that apply to your business.
                  </li>
                  <li>
                    Only sell things you are allowed to sell, and only use words, photos and logos
                    you have the right to use. Don&apos;t use Kgosi for anything illegal, harmful or
                    misleading.
                  </li>
                  <li>
                    What you add to your store stays yours. You let us store it and show it on your
                    store so we can run the store for you.
                  </li>
                  <li>
                    Keep your sign-in details to yourself, and tell us at {mail} if you think
                    someone else has used your account.
                  </li>
                  <li>
                    We may put a store on hold if it breaks these terms or the law, and we tell the
                    owner why.
                  </li>
                </ul>
              ),
            },
            {
              title: "For shoppers",
              body: (
                <p>
                  When you buy from a store on Kgosi, you buy from that store, not from Kgosi. The
                  store handles your order, delivery and any return, under its own returns policy
                  and your rights under the Consumer Protection Act. If something is wrong with an
                  order, contact the store.
                </p>
              ),
            },
            {
              title: "Personal information",
              body: (
                <p>
                  Our{" "}
                  <Link href={PRIVACY_HREF} style={TEXT_LINK_STYLE}>
                    privacy notice
                  </Link>{" "}
                  explains what personal information we keep, why, and your rights under POPIA.
                </p>
              ),
            },
            {
              title: "Keeping Kgosi running",
              body: (
                <p>
                  We work to keep Kgosi and your store online and safe, but sometimes it may be
                  briefly unavailable, for example while we update it. Nothing in these terms limits
                  the rights you have by law, including under the Consumer Protection Act.
                </p>
              ),
            },
            {
              title: "Changes and the law",
              body: (
                <p>
                  When we change these terms we update the date below and email store owners about
                  any change that matters to them. These terms are governed by the laws of the
                  Republic of South Africa.
                </p>
              ),
            },
          ]}
        />
        <p style={SMALL_PRINT_STYLE}>Last updated {TERMS_UPDATED}</p>
      </PolicyColumn>
    </MarketingShell>
  );
}
