// /crm/emails/<id>: "Open full size" from an email's preview (CE-emails).
// Kgosi staff only (a plain 404 for anyone else), and a 404 for an email that
// holds a private link. The drawing opens the email itself; this shows it in
// the CRM frame, in an iframe with an empty sandbox (a stand-in, listed in
// the step 18 report).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppFrame } from "@/components/platform/AppFrame";
import { CrmHead } from "@/components/platform/crm/CrmPage";
import { requireAdmin } from "@/lib/platform";
import { crmFrame, CRM_LINKS } from "@/lib/crm/frame";
import { storeIdSchema } from "@/lib/crm/stores";
import { crmEmail } from "@/lib/crm/emails-page";
import e from "../emails.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Email · Kgosi CRM", robots: { index: false, follow: false } };

export default async function CrmEmailFull({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireAdmin(CRM_LINKS.emails);
  const { id } = await params;
  const parsed = storeIdSchema.safeParse(id); // the same id shape (cuid)
  if (!parsed.success) notFound();
  const email = await crmEmail(parsed.data);
  if (!email || email.preview.privateNote) notFound();
  return (
    <AppFrame {...crmFrame(viewer, CRM_LINKS.emails, "Emails")}>
      <div className={e.page}>
        <CrmHead kick="Kgosi CRM · Emails" title={email.title} lead={email.preview.meta} titleClass={e.title} />
        <section className={e.panel}>
          {email.preview.html ? (
            <iframe srcDoc={email.preview.html} sandbox="" title="The email as it was sent" className={e.full} />
          ) : (
            <p className={e.text}>{email.preview.text}</p>
          )}
        </section>
      </div>
    </AppFrame>
  );
}
