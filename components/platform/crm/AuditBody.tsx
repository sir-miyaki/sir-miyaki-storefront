// The audit log below its head (CA-audit-full, -empty, -open and -error):
// read inside Suspense, so CA-audit-full-load shows first.
import { AuditChips, AuditCount, AuditEmpty, AuditEntry, AuditError, AuditFilters, AuditList, OlderButton } from "@/components/platform/crm/Audit";
import { auditHref, getAuditEntry, listAudit, type AuditPage, type AuditParams } from "@/lib/crm/audit-log";

export async function AuditBody({ p, entryId }: { p: AuditParams; entryId: string }) {
  let page: AuditPage | null = null;
  let olderFailed = false;
  try {
    page = await listAudit(p);
  } catch {
    // The older pages didn't load: keep the first page in view and say so.
    olderFailed = true;
    if (p.pages > 1) {
      try {
        page = await listAudit({ ...p, pages: 1 });
      } catch {
        page = null;
      }
    }
  }
  const entry = entryId && page ? await getAuditEntry(entryId).catch(() => null) : null;
  return (
    <>
      {page ? (
        <>
          <AuditFilters p={p} people={page.people} />
          <AuditChips p={p} />
          <AuditCount total={page.total} p={p} />
          {page.rows.length ? <AuditList page={page} p={p} /> : <AuditEmpty p={p} />}
        </>
      ) : null}
      {olderFailed ? <AuditError retryHref={auditHref(p)} /> : null}
      {page?.older && !olderFailed ? <OlderButton href={auditHref(p, { pages: p.pages + 1 })} /> : null}
      {entry ? <AuditEntry row={entry} closeHref={auditHref(p)} /> : null}
    </>
  );
}
