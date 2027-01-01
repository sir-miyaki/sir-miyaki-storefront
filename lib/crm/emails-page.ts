// The CRM's Emails page (CE-emails) and the profile's "View email"
// (CI-emailed): emails Kgosi sent, each with what its preview needs. Server
// only: callers must have passed requireAdmin().
import { prisma } from "@/lib/db";
import type { PreviewEmail } from "@/components/platform/crm/EmailPreview";
import { emailStatus, emailTitle, previewMeta, privateNote, recipientWords, sentWhen, type EmailStatus, type Recipient } from "@/lib/crm/email-words";
import { firstName } from "@/lib/email/owner-emails";

export const EMAILS_SHOWN = 100;

export interface EmailRow {
  id: string;
  title: string;
  storeName: string;
  status: EmailStatus;
  sent: string;
  preview: PreviewEmail;
}

const SELECT = { id: true, to: true, subject: true, body: true, html: true, kind: true, storeId: true, sentAt: true, failedAt: true, createdAt: true } as const;
type Row = { id: string; to: string; subject: string; body: string; html: string | null; kind: string; storeId: string | null; sentAt: Date | null; failedAt: Date | null; createdAt: Date };

async function describe(rows: Row[]): Promise<EmailRow[]> {
  const storeIds = [...new Set(rows.map((r) => r.storeId).filter((x): x is string => !!x))];
  const emails = [...new Set(rows.map((r) => r.to.toLowerCase()))];
  const [stores, shoppers] = await Promise.all([
    storeIds.length
      ? prisma.store.findMany({ where: { id: { in: storeIds } }, select: { id: true, name: true, slug: true, members: { select: { user: { select: { email: true, name: true } } } } } })
      : Promise.resolve([]),
    storeIds.length ? prisma.shopper.findMany({ where: { storeId: { in: storeIds }, email: { in: emails } }, select: { storeId: true, email: true, firstName: true } }) : Promise.resolve([]),
  ]);
  const byStore = new Map(stores.map((s) => [s.id, s]));
  const shopperName = new Map(shoppers.map((s) => [`${s.storeId}|${s.email.toLowerCase()}`, s.firstName]));
  return rows.map((r) => {
    const s = r.storeId ? byStore.get(r.storeId) : undefined;
    const storeName = s ? s.name?.trim() || `kgosi.shop/${s.slug}` : "Kgosi";
    const to = r.to.toLowerCase();
    const owner = s?.members.find((m) => m.user.email.toLowerCase() === to);
    const fromSupport = r.kind.startsWith("support_") || r.kind === "owner_message";
    const shopper = r.storeId ? shopperName.get(`${r.storeId}|${to}`) : undefined;
    const recipient: Recipient = owner
      ? fromSupport
        ? { kind: "person", firstName: firstName(owner.user.name, "") || null }
        : { kind: "owner" } : shopper !== undefined ? { kind: "shopper", firstName: firstName(shopper, "") || null } : r.kind.startsWith("shopper_") ? { kind: "shopper", firstName: null } : { kind: "owner" };
    const from = fromSupport ? "Kgosi support" : storeName;
    const title = emailTitle(r.subject, recipient);
    const status = emailStatus(r);
    return {
      id: r.id,
      title,
      storeName,
      status,
      sent: r.sentAt ? sentWhen(r.sentAt) : "—",
      preview: {
        id: r.id,
        title,
        meta: previewMeta(from, recipient, r),
        from,
        to: recipientWords(recipient),
        subject: r.subject,
        html: r.html,
        text: r.body,
        privateNote: privateNote(r.kind, r),
        fullHref: `/crm/emails/${encodeURIComponent(r.id)}`,
      },
    };
  });
}

/** The newest EMAILS_SHOWN emails, oldest first, as CE-emails lists them. */
export async function listCrmEmails(): Promise<EmailRow[]> {
  const rows = await prisma.emailOutbox.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: EMAILS_SHOWN, select: SELECT });
  return describe(rows.reverse());
}

/** One email, for "View email" on a profile (only the store's own) or its full size. */
export async function crmEmail(id: string, storeId?: string): Promise<EmailRow | null> {
  const row = await prisma.emailOutbox.findUnique({ where: { id }, select: SELECT });
  if (!row || (storeId !== undefined && row.storeId !== storeId)) return null;
  return (await describe([row]))[0];
}
