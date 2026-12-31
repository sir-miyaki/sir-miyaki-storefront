// Who is doing a Kgosi CRM write, for its audit entry. The CRM checks staff
// on the server from the session (requireAdmin in lib/platform: the Kgosi
// admin role); nothing the browser sends decides it.
import { headers } from "next/headers";
import { requireAdmin, type Viewer } from "@/lib/platform";
import { prisma } from "@/lib/db";
import { recordAudit, type AuditActor } from "@/lib/crm/audit";

/** The staff member and their request, passed to every CRM write so it can
 *  write its audit entry in the same transaction. */
export interface CrmWho {
  actor: AuditActor;
  headers?: Headers | null;
}

/** The words the audit log shows for a role. */
export const STAFF_ROLE_LABEL: Record<string, string> = { kgosi_admin: "Kgosi admin" };

export function staffActor(viewer: Pick<Viewer, "id" | "name" | "email" | "role">): AuditActor {
  return { id: viewer.id, name: viewer.name?.trim() || viewer.email, role: viewer.role };
}

/** requireAdmin(), then who it is for the audit log. Anyone who isn't Kgosi
 *  staff gets the plain 404 before anything else runs. */
export async function requireStaff(nextPath = "/crm"): Promise<{ viewer: Viewer; who: CrmWho }> {
  const viewer = await requireAdmin(nextPath);
  return { viewer, who: { actor: staffActor(viewer), headers: await headers() } };
}

/** Logs a sensitive read (a client profile opened, an export) on its own,
 *  before the page or file is sent. */
export async function recordRead(who: CrmWho, entry: { action: "profile.opened" | "export.downloaded"; storeId?: string | null; item: string; after?: string }): Promise<void> {
  await prisma.$transaction((tx) => recordAudit(tx, { ...who, ...entry }));
}
