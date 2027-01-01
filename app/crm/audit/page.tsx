// /crm/audit (Kgosi staff only): the audit log, CA-audit-full on the CRM
// redesign canvas with its four states (loading, an entry opened, nothing
// found, older entries didn't load), phone and computer. Read only: there is
// no way here, or anywhere in the app, to change or delete an entry.
//
// ?q=, ?person=, ?range=7|30|all and ?type=<chip> filter; ?pages=N shows N
// pages ("Show older entries" adds one); ?entry=<id> opens an entry.
import { Suspense } from "react";
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { AuditHead, AuditLoading } from "@/components/platform/crm/Audit";
import { AuditBody } from "@/components/platform/crm/AuditBody";
import styles from "@/components/platform/crm/Crm.module.css";
import { requireAdmin } from "@/lib/platform";
import { crmFrame } from "@/lib/crm/frame";
import { parseAuditParams } from "@/lib/crm/audit-log";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Audit log · Kgosi CRM", robots: { index: false, follow: false } };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AuditPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireAdmin("/crm/audit");
  const sp = await searchParams;
  const p = parseAuditParams(sp);
  return (
    <AppFrame {...crmFrame(viewer, "/crm/audit", "Audit log")}>
      <AuditHead />
      <div className={styles.stack}>
        <Suspense fallback={<AuditLoading />}>
          <AuditBody p={p} entryId={one(sp.entry) ?? ""} />
        </Suspense>
      </div>
    </AppFrame>
  );
}
