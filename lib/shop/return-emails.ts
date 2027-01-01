// The five return emails (step 12, second canvas), words as drawn:
//  - EM-owner-return: Kgosi to each of the store's owners, when a shopper asks.
//  - EM-return-copy: the store to the shopper, a copy of what they sent.
//  - EM-return-approved: the store to the shopper, send it back.
//  - EM-return-declined: the store to the shopper, with the store's message.
//  - EM-refunded: the store to the shopper, once a refund went (built, but the
//    refund steps are shut: lib/shop/refund.ts).
// Each is queued in EmailOutbox in the same transaction as the change it
// tells of, with a dedupeKey so it goes once. Card details never appear.
import { renderEmail, type EmailPart, type RenderedEmail } from "@/lib/email/frame";
import { firstName } from "@/lib/email/owner-emails";
import { formatRand } from "@/lib/plans";
import { providerName, shortName } from "./order-emails";
import { lineLabel, linesCents, longDay, reasonLabel, theThing, type ReturnLineFacts } from "./return-words";

export const RETURN_KINDS = {
  owner: "owner_return",
  copy: "return_copy",
  approved: "return_approved",
  declined: "return_declined",
  refunded: "return_refunded",
} as const;

const base = (site: string) => site.replace(/\/+$/, "");
export const ownerReturnUrl = (site: string, slug: string, id: string) => `${base(site)}/dashboard/${slug}/orders/returns/${id}`;
export const shopperReturnsUrl = (site: string, slug: string) => `${base(site)}/${slug}/account/returns`;

const storeFooter = (storeName: string) =>
  `Questions about your order? Reply to this email and it goes to ${storeName}. You get this email because you bought from this store. Store runs on Kgosi.`;

export interface ReturnMailFacts {
  id: string;
  storeName: string;
  slug: string;
  reference: string;
  shopper: string;
  reason: string;
  message: string;
  lines: ReturnLineFacts[];
}

const greet = (heading: string, name: string) => {
  const first = firstName(name, "");
  return first ? `${heading}, ${first.slice(0, 60)}.` : `${heading}.`;
};

/** EM-owner-return, from Kgosi to one owner. */
export function ownerReturnEmail(r: ReturnMailFacts, ownerName: string, site: string): RenderedEmail {
  const who = shortName(r.shopper);
  const first = firstName(r.shopper, "The shopper").slice(0, 60);
  const asked = formatRand(linesCents(r.lines));
  return renderEmail({
    subject: `${who} asked to return ${r.lines.length === 1 ? "an item" : "items"} from ${r.reference}`,
    brand: { kind: "kgosi" },
    kicker: `${r.storeName} · Return request`,
    heading: greet("A shopper asked for a return", ownerName),
    parts: [
      { type: "paragraph", text: `${who} wants to return ${theThing(r.lines)} from order ${r.reference} and asked for ${asked} back. Reason picked: ${reasonLabel(r.reason)}.` },
      ...(r.message ? [{ type: "quote" as const, text: r.message }] : []),
      { type: "paragraph", text: `${first} is waiting for your answer. You can approve or decline it in your dashboard.` },
      { type: "button", label: "See the request", href: ownerReturnUrl(site, r.slug, r.id) },
    ],
    footer: "You keep 100% of your sales. You get this email because you have a store on Kgosi.",
    siteUrl: site,
  });
}

/** EM-return-copy, from the store to the shopper. */
export function returnCopyEmail(r: ReturnMailFacts, site: string): RenderedEmail {
  return renderEmail({
    subject: `We sent your return request for ${r.reference}`,
    brand: { kind: "store", name: r.storeName },
    kicker: `Order ${r.reference} · Return requested`,
    heading: greet("Your request is with the store", r.shopper),
    parts: [
      { type: "paragraph", text: `${r.storeName} usually replies within 2 working days. You’ll get an email with their answer.` },
      { type: "detail", label: "What you sent", value: [...r.lines.map((l) => `${lineLabel(l)} · ${formatRand(l.unitCents * l.qty)}`), `Reason: ${reasonLabel(r.reason)}`] },
      ...(r.message ? [{ type: "quote" as const, text: r.message }] : []),
      { type: "paragraph", text: "Want to add a photo? Reply to this email with it attached." },
      { type: "button", label: "See your returns", href: shopperReturnsUrl(site, r.slug) },
    ],
    footer: storeFooter(r.storeName),
    siteUrl: site,
  });
}

/** EM-return-approved, from the store to the shopper. With no returns
 *  address set (undrawn), the address part is left out and the line asks
 *  them to reply for it. */
export function returnApprovedEmail(r: ReturnMailFacts, returnsAddress: string, site: string): RenderedEmail {
  const asked = formatRand(linesCents(r.lines));
  const address = returnsAddress.trim();
  const parts: EmailPart[] = [
    {
      type: "paragraph",
      text: address
        ? `${r.storeName} agreed to refund ${theThing(r.lines)}. Send it back to the address below. They refund ${asked} once it arrives.`
        : `${r.storeName} agreed to refund ${theThing(r.lines)}. Reply to this email to ask where to send it. They refund ${asked} once it arrives.`,
    },
    ...(address ? [{ type: "detail" as const, label: "Send it to", value: address }] : []),
    { type: "detail", label: "Sending back", value: r.lines.map((l) => `${lineLabel(l)} · ${formatRand(l.unitCents * l.qty)}`) },
    { type: "paragraph", text: `Put your order number, ${r.reference}, inside the parcel so the store knows it’s yours.` },
  ];
  return renderEmail({
    subject: `Your return for ${r.reference} is approved`,
    brand: { kind: "store", name: r.storeName },
    kicker: `Order ${r.reference} · Return approved`,
    heading: greet("Your return is approved", r.shopper),
    parts,
    footer: storeFooter(r.storeName),
    siteUrl: site,
  });
}

/** EM-return-declined, from the store to the shopper, with the store's message. */
export function returnDeclinedEmail(r: ReturnMailFacts, declineMessage: string, site: string): RenderedEmail {
  return renderEmail({
    subject: `About your return for ${r.reference}`,
    brand: { kind: "store", name: r.storeName },
    kicker: `Order ${r.reference} · Return declined`,
    heading: greet("The store can’t accept this return", r.shopper),
    parts: [
      { type: "paragraph", text: `${r.storeName} looked at your request for ${theThing(r.lines)} and declined it. Here’s what they said:` },
      { type: "quote", text: declineMessage },
      { type: "paragraph", text: "To ask about it, reply to this email. Your reply goes straight to the store." },
    ],
    footer: storeFooter(r.storeName),
    siteUrl: site,
  });
}

/** EM-refunded, from the store to the shopper. Delivery shows as a row only
 *  when it was refunded too (undrawn). */
export function refundedEmail(
  r: ReturnMailFacts,
  refund: { cents: number; deliveryCents: number; provider: string; at: Date; note: string | null },
  site: string,
): RenderedEmail {
  const total = formatRand(refund.cents);
  return renderEmail({
    subject: `Your refund of ${total} for ${r.reference}`,
    brand: { kind: "store", name: r.storeName },
    kicker: `Order ${r.reference} · Refunded`,
    heading: greet("Your refund is on its way", r.shopper),
    parts: [
      {
        type: "paragraph",
        text: `${r.storeName} refunded ${total} on ${longDay(refund.at)}. ${providerName(refund.provider)} sends it back to the card or account you paid with. How long it takes depends on your bank.`,
      },
      {
        type: "rows",
        rows: [
          ...r.lines.map((l) => ({ label: lineLabel(l), value: formatRand(l.unitCents * l.qty) })),
          ...(refund.deliveryCents > 0 ? [{ label: "Delivery", value: formatRand(refund.deliveryCents) }] : []),
        ],
        total: { label: "Refunded", value: total },
      },
      ...(refund.note ? [{ type: "detail" as const, label: "A note from the store", value: [] }, { type: "quote" as const, text: refund.note }] : []),
    ],
    footer: storeFooter(r.storeName),
    siteUrl: site,
  });
}
