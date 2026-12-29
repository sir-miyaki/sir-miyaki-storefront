// Emails a store sends to its shoppers. Pure: builds the email, sends nothing.
import { renderEmail, type RenderedEmail } from "@/lib/email/frame";
import { inSentenceName } from "@/lib/email/words";

/** EM-back-in-stock (approved 20 Dec): the one email a shopper asked for when
 *  a sold-out product is back. Words as drawn. */
export function backInStockEmail(p: { storeName: string; productName: string; price: string; url: string }, site: string): RenderedEmail {
  const thing = inSentenceName(p.productName);
  return renderEmail({
    subject: `${p.productName} are back`,
    brand: { kind: "store", name: p.storeName },
    kicker: "Back in stock",
    heading: `${p.productName} are back.`,
    parts: [
      { type: "paragraph", text: `You asked us to tell you when ${thing} were back at ${p.storeName}. They are, at ${p.price}.` },
      { type: "button", label: `See ${thing}`, href: p.url },
      { type: "paragraph", text: `This is the one email you asked for. We won’t email you about ${thing} again unless you ask.`, size: 14 },
    ],
    footer: `You get this email because you asked ${p.storeName} to tell you when this was back. Store runs on Kgosi.`,
    siteUrl: site,
  });
}
