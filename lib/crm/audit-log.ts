// Reading the Kgosi CRM audit log (CA-audit-full and its loading, opened,
// nothing-found and older-entries-didn't-load states). Only reads: entries
// are written by recordAudit() (lib/crm/audit.ts) and never changed.
import { prisma } from "@/lib/db";
import { AUDIT_ACTIONS, type AuditAction } from "@/lib/crm/audit";
import { AUDIT_PAGE_SIZE, AUDIT_RANGES, MAX_AUDIT_PAGES, toRow, type AuditPage, type AuditParams } from "@/lib/crm/audit-words";
import type { AuditRow } from "@/lib/crm/audit-words";

export * from "@/lib/crm/audit-words";

function whereFor(p: AuditParams, now: Date) {
  const days = AUDIT_RANGES.find((r) => r.key === p.range)?.days ?? null;
  const has = { contains: p.q, mode: "insensitive" as const };
  // Words match an action by its shown name too ("gave credit").
  const actions = p.q
    ? (Object.entries(AUDIT_ACTIONS) as [AuditAction, { label: string }][]).filter(([, a]) => a.label.toLowerCase().includes(p.q.toLowerCase())).map(([k]) => k)
    : [];
  return {
    ...(p.chip === "all" ? {} : { category: p.chip }),
    ...(p.person ? { actorId: p.person } : {}),
    ...(days ? { createdAt: { gte: new Date(now.getTime() - days * 86_400_000) } } : {}),
    ...(p.q ? { OR: [{ item: has }, { actorName: has }, { before: has }, { after: has }, { note: has }, ...(actions.length ? [{ action: { in: actions } }] : [])] } : {}),
  };
}

export async function listAudit(p: AuditParams, now: Date = new Date()): Promise<AuditPage> {
  const where = whereFor(p, now);
  const size = AUDIT_PAGE_SIZE * p.pages;
  const [rows, total, people] = await Promise.all([
    prisma.crmAuditEntry.findMany({ where, orderBy: { number: "desc" }, take: size + 1 }),
    prisma.crmAuditEntry.count({ where }),
    prisma.crmAuditEntry.findMany({ distinct: ["actorId"], select: { actorId: true, actorName: true }, orderBy: { actorId: "asc" }, take: 100 }),
  ]);
  return {
    rows: rows.slice(0, size).map(toRow),
    total,
    older: rows.length > size && p.pages < MAX_AUDIT_PAGES,
    people: people.map((x) => ({ id: x.actorId, name: x.actorName })),
  };
}

export async function getAuditEntry(id: string): Promise<AuditRow | null> {
  if (!/^[a-z0-9]{10,40}$/.test(id)) return null;
  const e = await prisma.crmAuditEntry.findUnique({ where: { id } });
  return e ? toRow(e) : null;
}
