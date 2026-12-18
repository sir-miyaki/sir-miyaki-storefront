import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell, ui } from "@/components/platform/AppShell";
import { requireAdmin } from "@/lib/platform";
import { getEmail } from "@/lib/crm/queries";
import { storeIdSchema } from "@/lib/crm/stores";
import { CRM_AREA, CRM_NAV, formatWhen } from "@/lib/crm/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Email · Kgosi CRM", robots: { index: false, follow: false } };

export default async function CrmEmailPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireAdmin("/crm/emails");
  const { id } = await params;
  const parsed = storeIdSchema.safeParse(id); // same id shape (cuid)
  if (!parsed.success) notFound();
  const email = await getEmail(parsed.data);
  if (!email) notFound();
  return (
    <AppShell area={CRM_AREA} nav={CRM_NAV} who={viewer.email}>
      <p className={ui.eyebrow}>
        <Link href="/crm/emails">Emails</Link> / {email.kind}
      </p>
      <h1 className={ui.h2}>{email.subject}</h1>
      <p className={`${ui.notice} ${ui.section}`}>On the test site nothing is sent: emails wait here.</p>
      <dl className={`${ui.card} ${ui.stack} ${ui.section}`} style={{ gap: 10 }}>
        <div>
          <dt className={ui.statLabel}>To</dt>
          <dd style={{ margin: 0 }}>{email.to}</dd>
        </div>
        <div>
          <dt className={ui.statLabel}>Store</dt>
          <dd style={{ margin: 0 }}>
            {email.store ? <a href={`/crm/stores/${email.store.id}`}>{email.store.name}</a> : "—"}
          </dd>
        </div>
        <div>
          <dt className={ui.statLabel}>Send after · sent</dt>
          <dd style={{ margin: 0 }}>
            {formatWhen(email.sendAfter)} · {email.sentAt ? formatWhen(email.sentAt) : "Not yet"}
          </dd>
        </div>
      </dl>
      <h2 className={ui.h3}>Body (plain text)</h2>
      {/* Rendered as text, never as HTML. */}
      <pre className={ui.code} style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", margin: 0 }}>
        {email.body}
      </pre>
    </AppShell>
  );
}
