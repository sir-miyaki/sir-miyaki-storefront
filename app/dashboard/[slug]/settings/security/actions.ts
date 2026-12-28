"use server";
// Settings, Security's server actions. Each checks who is signed in and that
// they own the store (requireStoreAccess) before it touches anything, counts
// against a per-person limit (lib/rate-limit.ts), and works only on the
// signed-in person's own password, two-step sign-in and sessions: no id of a
// person ever comes from the browser.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { goTo } from "@/lib/dashboard/go-to";
import { auth } from "@/lib/kgosi-auth";
import { requireStoreAccess } from "@/lib/platform";
import { LIMITS, hit, rateLimitEnabled } from "@/lib/rate-limit";
import { changePassword, confirmTwoStep, newBackupCodes, signOutOthers, signOutSession, startTwoStep, turnOffTwoStep } from "@/lib/dashboard/security";
import { queueOwnerPassword, queueTwoStepOff, queueTwoStepOn } from "@/lib/email/owner-queue";
import { MAX_PASSWORD, PASSWORD_ERRORS, TOO_LONG, TOO_MANY, WRONG_OFF_PASSWORD, WRONG_SETUP_CODE, cleanCode, type PasswordErrors } from "@/lib/dashboard/security-text";

function cleanSlug(slug: unknown): string {
  return typeof slug === "string" && /^[a-z0-9-]{1,40}$/.test(slug) ? slug : "-";
}

function text(form: FormData, name: string): string {
  const v = form.get(name);
  return typeof v === "string" ? v : "";
}

async function owner(slugArg: string) {
  const slug = cleanSlug(slugArg);
  const { viewer } = await requireStoreAccess(slug, ["owner"]);
  const h = await headers();
  const session = (await auth.api.getSession({ headers: h })) as { session?: { id?: string } } | null;
  return { slug, viewer, h, sessionId: session?.session?.id ?? null, tab: `/dashboard/${slug}/settings/security` };
}

function limited(userId: string): boolean {
  return rateLimitEnabled() && !hit(`security:${userId}`, LIMITS.security).ok;
}

/** target: with scripts, the page to load next (lib/dashboard/go-to.ts). */
export type PasswordState = { errors: PasswordErrors; target?: string };

/** OS-security-pw: Save new password. */
export async function changePasswordAction(slugArg: string, _prev: PasswordState, form: FormData): Promise<PasswordState> {
  const { slug, viewer, h, tab } = await owner(slugArg);
  if (limited(viewer.id)) return { errors: { current: TOO_MANY } };
  const res = await changePassword(h, text(form, "current"), text(form, "next"), text(form, "again"));
  if (!res.ok) return { errors: res.errors };
  await queueOwnerPassword(viewer.id, slug, h.get("user-agent"));
  return goTo(`${tab}?done=password`);
}

/** "Sign out" beside one device (OS-session-out). */
export async function signOutSessionAction(slugArg: string, sessionId: string): Promise<void> {
  const { viewer, sessionId: current, tab } = await owner(slugArg);
  if (limited(viewer.id)) redirect(`${tab}?limit=1`);
  const device = await signOutSession(viewer.id, current, typeof sessionId === "string" ? sessionId.slice(0, 64) : "");
  redirect(device ? `${tab}?out=${encodeURIComponent(device.label)}` : tab);
}

/** "Sign out everywhere else" (OS-session-out-all). */
export async function signOutOthersAction(slugArg: string): Promise<void> {
  const { viewer, sessionId, tab } = await owner(slugArg);
  if (!sessionId) redirect(tab);
  if (limited(viewer.id)) redirect(`${tab}?limit=1`);
  await signOutOthers(viewer.id, sessionId);
  redirect(`${tab}?out=all`);
}

export type CodesState = { codes: string[] | null; error: string | null };

export type PasswordStepState = { error: string | null; target?: string };

/** "Continue" on OS-2fa-password: the password first, with the same account
 *  lock and per-person limit as turning two-step sign-in off. */
export async function twoStepPasswordAction(slugArg: string, _prev: PasswordStepState, form: FormData): Promise<PasswordStepState> {
  const { viewer, tab } = await owner(slugArg);
  if (limited(viewer.id)) return { error: TOO_MANY };
  if (text(form, "password").length > MAX_PASSWORD) return { error: TOO_LONG };
  const res = await startTwoStep(viewer.id, text(form, "password"));
  if (res === "locked") return { error: TOO_MANY };
  if (res === "wrong") return { error: PASSWORD_ERRORS.wrongCurrent };
  return goTo(res === "on" ? tab : `${tab}?twostep=setup`);
}

/** "Check code" on OS-2fa-setup: the backup codes come back this once. */
export async function confirmTwoStepAction(slugArg: string, _prev: CodesState, form: FormData): Promise<CodesState> {
  const { slug, viewer } = await owner(slugArg);
  if (limited(viewer.id)) return { codes: null, error: TOO_MANY };
  const codes = await confirmTwoStep(viewer.id, cleanCode(form.get("code")));
  if (codes) await queueTwoStepOn(viewer.id, slug);
  return codes ? { codes, error: null } : { codes: null, error: WRONG_SETUP_CODE };
}

/** "New backup codes" on OS-2fa-on. */
export async function newBackupCodesAction(slugArg: string, _prev: CodesState): Promise<CodesState> {
  const { viewer } = await owner(slugArg);
  if (limited(viewer.id)) return { codes: null, error: TOO_MANY };
  return { codes: await newBackupCodes(viewer.id), error: null };
}

export type TurnOffState = { error: string | null; target?: string };

/** "Turn off" on OS-2fa-off: needs the password (OS-2fa-off-wrong). */
export async function turnOffTwoStepAction(slugArg: string, _prev: TurnOffState, form: FormData): Promise<TurnOffState> {
  const { slug, viewer, tab } = await owner(slugArg);
  if (limited(viewer.id)) return { error: TOO_MANY };
  if (text(form, "password").length > MAX_PASSWORD) return { error: TOO_LONG };
  const res = await turnOffTwoStep(viewer.id, text(form, "password"));
  if (res === "locked") return { error: TOO_MANY };
  if (res === "wrong") return { error: WRONG_OFF_PASSWORD };
  await queueTwoStepOff(viewer.id, slug);
  return goTo(tab);
}
