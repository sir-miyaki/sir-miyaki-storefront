// The two emails Kgosi support sends a store owner (design file 3, approved
// 28 Dec): EM-support-reply, a staff member's answer to the owner's question,
// and EM-support-access, when Kgosi staff start support access to the owner's
// dashboard. Pure: the CRM queues them in its own transactions.
import { renderEmail, type RenderedEmail } from "@/lib/email/frame";
import { dayMonth } from "@/lib/email/owner-emails";

/** The grey line under both emails, as drawn. */
export const SUPPORT_FOOTER = "You keep 100% of your sales. You get this email because you have a store on Kgosi.";

/** "09:42" in South African time. */
export function sastTime(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Johannesburg" }).format(d);
}

/** EM-support-reply. */
export function supportReplyEmail(
  p: { ownerName: string; staffName: string; subject: string; askedAt: Date; question: string; reply: string; slug: string },
  site: string,
): RenderedEmail {
  return renderEmail({
    subject: `Re: ${p.subject}`,
    brand: { kind: "kgosi" },
    kicker: "Kgosi · Support",
    heading: `${p.staffName} from Kgosi replied.`,
    parts: [
      { type: "detail", label: `You asked on ${dayMonth(p.askedAt)}`, value: [] },
      { type: "quote", text: p.question },
      { type: "detail", label: `${p.staffName}’s reply`, value: [] },
      { type: "quote", text: p.reply },
      { type: "button", label: "Reply in your dashboard", href: `${site}/dashboard/${p.slug}` },
    ],
    footer: SUPPORT_FOOTER,
    siteUrl: site,
  });
}

/** EM-support-access. */
export function supportAccessEmail(p: { staffName: string; storeName: string; startedAt: Date; endsAt: Date }, site: string): RenderedEmail {
  return renderEmail({
    subject: "The Kgosi team opened your dashboard",
    brand: { kind: "kgosi" },
    kicker: "Kgosi · Support access",
    heading: "Kgosi support is in your dashboard.",
    parts: [
      {
        type: "paragraph",
        size: 15,
        text: `${p.staffName} from the Kgosi team started support access to ${p.storeName} on ${dayMonth(p.startedAt)} at ${sastTime(p.startedAt)}, to help with your question. It ends by itself at ${sastTime(p.endsAt)}.`,
      },
      { type: "paragraph", size: 15, text: "Every page they open is logged." },
      { type: "paragraph", size: 14, text: "Didn’t ask for help? Change your password, then tell us from your dashboard." },
    ],
    footer: SUPPORT_FOOTER,
    siteUrl: site,
  });
}
