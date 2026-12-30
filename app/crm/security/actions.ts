"use server";
// Your security in the Kgosi CRM (CU-security-pw, CU-security-pwdone): the
// signed-in staff member's own password, backup codes and sign-ins. Each
// action starts with requireAdmin() (a 404 for anyone else), counts against
// the per-person security limit, works only on the signed-in person's own
// account (no person's id comes from the browser) and writes an audit entry.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { goTo } from "@/lib/dashboard/go-to";
import { auth } from "@/lib/kgosi-auth";
import { prisma } from "@/lib/db";
import { requireAdmin, type Viewer } from "@/lib/platform";
import { LIMITS, hit, rateLimitEnabled } from "@/lib/rate-limit";
import { recordAudit, type AuditAction } from "@/lib/crm/audit";
import { changePassword, newBackupCodes, signOutOthers, signOutSession } from "@/lib/dashboard/security";
import { TOO_MANY } from "@/lib/dashboard/security-text";
import type { PasswordState, CodesState } from "@/app/dashboard/[slug]/settings/security/actions";

const PAGE = "/crm/security";

function text(form: FormData, name: string): string {
  const v = form.get(name);
  return typeof v === "string" ? v.slice(0, 1024) : "";
}

async function staff() {
  const viewer = await requireAdmin(PAGE);
  const h = await headers();
  const session = (await auth.api.getSession({ headers: h })) as { session?: { id?: string } } | null;
  return { viewer, h, sessionId: session?.session?.id ?? null };
}

function limited(userId: string): boolean {
  return rateLimitEnabled() && !hit(`security:${userId}`, LIMITS.security).ok;
}

/** The change is made by Better Auth's own call, so the entry follows it in
 *  its own transaction, straight after. */
async function audit(viewer: Viewer, h: Headers, action: AuditAction, before: string, after: string): Promise<void> {
  await prisma.$transaction((tx) =>
    recordAudit(tx, { actor: { id: viewer.id, name: viewer.name || viewer.email, role: viewer.role }, action, item: `${viewer.name || viewer.email}'s account`, before, after, headers: h }),
  );
}

/** CU-security-pw: Save new password. */
export async function crmChangePasswordAction(_prev: PasswordState, form: FormData): Promise<PasswordState> {
  const { viewer, h } = await staff();
  if (limited(viewer.id)) return { errors: { current: TOO_MANY } };
  const res = await changePassword(h, text(form, "current"), text(form, "next"), text(form, "again"));
  if (!res.ok) return { errors: res.errors };
  await audit(viewer, h, "password.changed", "Old password", "New password, other devices signed out");
  return goTo(`${PAGE}?done=password`);
}

/** "New backup codes": eight fresh codes, shown this once. */
export async function crmNewBackupCodesAction(_prev: CodesState): Promise<CodesState> {
  const { viewer, h } = await staff();
  if (limited(viewer.id)) return { codes: null, error: TOO_MANY };
  const codes = await newBackupCodes(viewer.id);
  if (codes) await audit(viewer, h, "backup_codes.renewed", "Old backup codes", "8 new backup codes");
  return { codes, error: null };
}

/** "Sign out" beside one device. */
export async function crmSignOutSessionAction(sessionId: string): Promise<void> {
  const { viewer, h, sessionId: current } = await staff();
  if (limited(viewer.id)) redirect(`${PAGE}?limit=1`);
  const device = await signOutSession(viewer.id, current, typeof sessionId === "string" ? sessionId.slice(0, 64) : "");
  if (device) await audit(viewer, h, "signin.signed_out", `Signed in on ${device.label}`, "Signed out");
  redirect(PAGE);
}

/** "Sign out everywhere else". */
export async function crmSignOutOthersAction(): Promise<void> {
  const { viewer, h, sessionId } = await staff();
  if (!sessionId) redirect(PAGE);
  if (limited(viewer.id)) redirect(`${PAGE}?limit=1`);
  const n = await signOutOthers(viewer.id, sessionId);
  await audit(viewer, h, "signin.signed_out", `${n + 1} ${n + 1 === 1 ? "device" : "devices"}`, "This device only");
  redirect(PAGE);
}
