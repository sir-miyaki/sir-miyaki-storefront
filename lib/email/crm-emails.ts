// Emails the Kgosi team sends from the CRM (step 18): EM-store-claim,
// EM-plan-refunded and EM-refund-declined (design file 3, approved 28 Dec),
// and the owner email of CI-email / CI-emailed. Every one goes through the
// outbox, to the store's own owner (or the address the store was made for).
import { renderEmail, type RenderedEmail } from "@/lib/email/frame";
import { formatRand, getPlan } from "@/lib/plans";
import { dayMonth, firstName, PLAN_FOOTER } from "@/lib/email/owner-emails";

const base = (site: string) => site.replace(/\/+$/, "");

/** EM-store-claim: the Kgosi team set up a store for a new owner. */
export function storeClaimEmail(p: { name: string; storeName: string; slug: string; link: string }, site: string): RenderedEmail {
  const who = p.name.trim().split(/\s+/)[0];
  return renderEmail({
    subject: "Your Kgosi store is ready for you",
    brand: { kind: "kgosi" },
    kicker: "Kgosi · Your new store",
    heading: who ? `Your store is ready for you, ${who}.` : "Your store is ready for you.",
    parts: [
      { type: "paragraph", size: 15, text: `The Kgosi team set up ${p.storeName} for you at kgosi.shop/${p.slug}. Claim it to set your password and start selling.` },
      { type: "button", label: "Claim your store", href: p.link },
      { type: "paragraph", size: 14, text: "The link works for 7 days and only once. If you weren’t expecting it, you can ignore it." },
    ],
    footer: "You get this email because the Kgosi team set up a store for you.",
    siteUrl: site,
  });
}

/** EM-plan-refunded: the Kgosi team recorded a refund of a plan payment. */
export function planRefundedEmail(p: { name: string; storeName: string; slug: string; plan: string; amountCents: number; paidAt: Date }, site: string): RenderedEmail {
  const amount = formatRand(p.amountCents);
  const plan = getPlan(p.plan).name;
  return renderEmail({
    subject: `Your ${amount} Kgosi refund is on its way`,
    brand: { kind: "kgosi" },
    kicker: "Kgosi · Refund",
    heading: `Your refund is on its way, ${firstName(p.name, p.storeName)}.`,
    parts: [
      {
        type: "paragraph",
        size: 15,
        text: `Kgosi refunded ${amount} for your ${plan} plan payment on ${dayMonth(p.paidAt)}. PayFast sends it back to the card you paid with. How long it takes depends on your bank.`,
      },
      { type: "rows", rows: [{ label: `${plan} plan, ${dayMonth(p.paidAt)}`, value: amount }], total: { label: "Refunded", value: amount } },
      { type: "button", label: "See your plan and payments", href: `${base(site)}/dashboard/${p.slug}/settings/plan` },
    ],
    footer: PLAN_FOOTER,
    siteUrl: site,
  });
}

/** EM-refund-declined: the team couldn't refund a payment the owner asked about. */
export function refundDeclinedEmail(
  p: { name: string; storeName: string; plan: string; amountCents: number; paidAt: Date; askedAt: Date; note: string },
  site: string,
): RenderedEmail {
  const note = p.note.trim();
  return renderEmail({
    subject: "About your Kgosi refund request",
    brand: { kind: "kgosi" },
    kicker: "Kgosi · Refund request",
    heading: `We can’t refund this payment, ${firstName(p.name, p.storeName)}.`,
    parts: [
      {
        type: "paragraph",
        size: 15,
        text: `You asked on ${dayMonth(p.askedAt)} for a refund of ${formatRand(p.amountCents)}, your ${getPlan(p.plan).name} plan payment on ${dayMonth(p.paidAt)}. That’s more than 30 days after the payment, so the refund policy doesn’t cover it.`,
      },
      ...(note ? [{ type: "detail" as const, label: "A note from Kgosi", value: [] }, { type: "quote" as const, text: note }] : []),
      { type: "button", label: "Read the refund policy", href: `${base(site)}/refunds` },
    ],
    footer: PLAN_FOOTER,
    siteUrl: site,
  });
}

/** CI-emailed's email: a staff member's own words to the store's owner. */
export function ownerMessageEmail(p: { subject: string; message: string; staffName: string }, site: string): RenderedEmail {
  return renderEmail({
    subject: p.subject,
    brand: { kind: "kgosi" },
    kicker: "Kgosi support",
    heading: p.subject,
    parts: [
      { type: "paragraph", size: 15, text: p.message },
      { type: "paragraph", size: 15, text: `${p.staffName}, Kgosi support` },
    ],
    footer: "You're getting this because you have a store on Kgosi. Reply to this email to answer.",
    siteUrl: site,
  });
}
