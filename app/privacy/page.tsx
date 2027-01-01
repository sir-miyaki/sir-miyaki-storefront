// Kgosi privacy notice, route /privacy, laid out as the original shop's policy
// page (masthead, rows, "Last updated" line), the same layout as /refunds.
// It covers Kgosi's own site and the stores on it, in plain words: who is
// responsible, what personal information is kept and why, how long, who else
// processes it, cookies, and the POPIA rights (the row with id "popia", which
// every footer's POPIA link points to). The old shop's /policy/privacy address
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
import { POPIA_ANCHOR, TERMS_HREF } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy notice · Kgosi" };

const PRIVACY_UPDATED = "1 January 2027";

/** The Information Regulator's own site, where POPIA complaints are lodged. */
const REGULATOR_URL = "https://inforegulator.org.za";

const mail = (
  <a href={`mailto:${CONTACT_EMAIL}`} style={TEXT_LINK_STYLE}>
    {CONTACT_EMAIL}
  </a>
);

export default function PrivacyPage() {
  return (
    <MarketingShell>
      <PageHead
        kicker="Legal"
        title="Privacy notice"
        sub="What personal information Kgosi keeps, why we keep it, who else handles it and how you can see, fix or remove yours."
      />
      <PolicyColumn>
        <PolicyRows
          rows={[
            {
              title: "Who we are",
              body: (
                <p>
                  Kgosi is a sole proprietorship of Tshepo Seleke, based in Gauteng, South Africa.
                  Kgosi lets brands run their own online stores at kgosi.shop. Tshepo Seleke is our
                  Information Officer. You can reach us at {mail}.
                </p>
              ),
            },
            {
              title: "Who is responsible for what",
              body: (
                <ul>
                  <li>
                    For store owners and their staff, Kgosi decides what we keep about you and
                    why, so we are responsible for it.
                  </li>
                  <li>
                    For shoppers, the store you buy from or sign up with is responsible for your
                    information. Kgosi keeps it on the store&apos;s behalf, uses it only to run
                    that store for them, and never sells it or uses it for our own marketing.
                  </li>
                </ul>
              ),
            },
            {
              title: "What we keep",
              body: (
                <ul>
                  <li>
                    Store owner and staff accounts: your name, email address and a scrambled
                    (hashed) copy of your password, never the password itself. While you are
                    signed in we also keep the date, your IP address and your browser&apos;s name,
                    so we can spot sign-ins that aren&apos;t yours.
                  </li>
                  <li>
                    Stores: the details you add, such as your store&apos;s name, logo, products,
                    contact email, WhatsApp number, social pages and your PayFast merchant
                    details, so payments go into your own PayFast account.
                  </li>
                  <li>
                    Subscriptions: your plan, trial dates and the reference PayFast gives us for
                    your saved card. We never see or keep your card number.
                  </li>
                  <li>
                    Orders: when you buy from a store, your name, email address, phone number,
                    delivery address and what you ordered, so the store can deliver it and you
                    can see your order.
                  </li>
                  <li>
                    Newsletter sign-ups: when you join a store&apos;s mailing list, your email
                    address and when you agreed to hear from that store.
                  </li>
                </ul>
              ),
            },
            {
              title: "Why we keep it",
              body: (
                <ul>
                  <li>To give store owners their account, store and dashboard, and to bill their plan.</li>
                  <li>To take orders and payments for each store and send order emails.</li>
                  <li>
                    To send a store&apos;s newsletter only to people who asked for it. Every
                    newsletter email has a link to unsubscribe.
                  </li>
                  <li>
                    To keep Kgosi safe, for example by limiting repeated sign-in attempts and
                    stopping fraud.
                  </li>
                  <li>To keep the records the law asks a business to keep.</li>
                </ul>
              ),
            },
            {
              title: "Cookies and your browser",
              body: (
                <ul>
                  <li>
                    We use essential cookies to keep store owners and staff signed in. Shoppers
                    don&apos;t need an account, so shopping on a store sets none of them.
                  </li>
                  <li>
                    Your bag and wishlist on a store are kept in your own browser, not on our
                    servers, until you place an order. Your cookie choice is kept there too.
                  </li>
                  <li>
                    Analytics cookies run only if you accept them in the cookie banner. They stay
                    off until you do, and you can change your choice any time. We don&apos;t use
                    advertising cookies.
                  </li>
                  <li>
                    We count visits only after you agree in the cookie box, with a tag that
                    changes every day and keeps no IP address. Store owners see totals, where
                    visits came from and the most viewed products.
                  </li>
                </ul>
              ),
            },
            {
              title: "Who else handles it",
              body: (
                <ul>
                  <li>
                    PayFast takes payments: both the subscriptions store owners pay Kgosi and what
                    shoppers pay each store. You enter your card on PayFast&apos;s own page, so
                    card details never reach Kgosi.
                  </li>
                  <li>
                    Paystack takes payments for stores that choose it: what shoppers pay those
                    stores. You enter your card on Paystack’s own page, so card details never reach
                    Kgosi.
                  </li>
                  <li>
                    Our hosting provider runs the servers and the database Kgosi is stored on.
                  </li>
                  <li>The email service we use delivers account, order and newsletter emails.</li>
                  <li>
                    Each of them may use your information only to do that job for us. We don&apos;t
                    sell personal information to anyone.
                  </li>
                </ul>
              ),
            },
            {
              title: "How long we keep it",
              body: (
                <ul>
                  <li>
                    Accounts and stores: for as long as the account is open. A cancelled store goes
                    on hold rather than being deleted, so its owner can come back to it. Ask us and
                    we delete the account and store.
                  </li>
                  <li>
                    Orders: for five years after the order, because tax law asks businesses to keep
                    their sales records that long.
                  </li>
                  <li>
                    Newsletter sign-ups: until you unsubscribe, or the store is deleted.
                  </li>
                  <li>Sign-in sessions: they end after 7 days, or when you sign out.</li>
                </ul>
              ),
            },
            {
              title: "Keeping it safe",
              body: (
                <p>
                  Kgosi is only served over a secure connection, passwords are hashed, each store
                  owner can only reach their own store&apos;s information, and we limit repeated
                  attempts to sign in. If we ever learn that someone got to personal information
                  they shouldn&apos;t have, we tell the Information Regulator and the people
                  affected, as POPIA requires.
                </p>
              ),
            },
            {
              title: (
                <span id={POPIA_ANCHOR} style={{ scrollMarginTop: 96 }}>
                  Your rights under POPIA
                </span>
              ),
              body: (
                <>
                  <p>
                    Kgosi handles personal information in line with the Protection of Personal
                    Information Act (POPIA). You may ask us:
                  </p>
                  <ul>
                    <li>whether we hold information about you, and for a copy of it;</li>
                    <li>to correct it, or to delete it when we no longer need to keep it;</li>
                    <li>to stop using it for a purpose you object to, such as a newsletter.</li>
                  </ul>
                  <p>
                    Email {mail} from the address we have for you, so we know the request is yours,
                    and we answer within 30 days. If you bought from or signed up with a store, you
                    can also ask the store, and we help it answer.
                  </p>
                </>
              ),
            },
            {
              title: "Complaints",
              body: (
                <p>
                  If you&apos;re unhappy with how we handled your information, tell us first at{" "}
                  {mail} and we&apos;ll try to put it right. You can also complain to the
                  Information Regulator, South Africa&apos;s privacy authority, through its website{" "}
                  <a href={REGULATOR_URL} style={TEXT_LINK_STYLE} target="_blank" rel="noopener noreferrer">
                    inforegulator.org.za
                  </a>
                  .
                </p>
              ),
            },
            {
              title: "Changes to this notice",
              body: (
                <p>
                  When we change this notice we update the date below, and we email store owners
                  about any change that matters to them. Our{" "}
                  <Link href={TERMS_HREF} style={TEXT_LINK_STYLE}>
                    terms
                  </Link>{" "}
                  explain how Kgosi works for store owners.
                </p>
              ),
            },
          ]}
        />
        <p style={SMALL_PRINT_STYLE}>Last updated {PRIVACY_UPDATED}</p>
      </PolicyColumn>
    </MarketingShell>
  );
}
