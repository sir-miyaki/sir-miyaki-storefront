// Queues build step 4's owner emails (lib/email/account-emails.ts) in the
// EmailOutbox, at the moments the app already has: a password reset asked
// for, the password changed, two-step sign-in on or off, a sign-in from a new
// device, and PayFast or Paystack linked. Server only.
//
// Only a store owner gets these. Nothing here logs, and nothing queued holds
// a password, a key, a secret, a code or a reset token other than Better
// Auth's own reset link in the reset email itself.
import { prisma } from "@/lib/db";
import { publicUrl } from "@/lib/secret";
import { deviceFrom } from "@/lib/dashboard/security-text";
import type { RenderedEmail } from "@/lib/email/frame";
import {
  newSigninEmail,
  ownerPasswordEmail,
  ownerResetEmail,
  payfastLinkedEmail,
  paystackLinkedEmail,
  twoStepOffEmail,
  twoStepOnEmail,
} from "@/lib/email/account-emails";

interface Owner {
  id: string;
  email: string;
  name: string;
  /** The first store they own, for the email's link. */
  store: { id: string; slug: string };
}

/** The person, if they own a store; null for staff and the Kgosi team. */
async function ownerOf(userId: string): Promise<Owner | null> {
  const m = await prisma.storeMember.findFirst({
    where: { userId, role: "owner" },
    orderBy: { createdAt: "asc" },
    select: { store: { select: { id: true, slug: true } }, user: { select: { id: true, email: true, name: true } } },
  });
  return m ? { ...m.user, store: m.store } : null;
}

async function queue(to: string, storeId: string | null, kind: string, email: RenderedEmail, dedupeKey: string | null = null): Promise<void> {
  await prisma.emailOutbox.createMany({
    data: [{ to, storeId, kind, subject: email.subject, body: email.text, html: email.html, dedupeKey }],
    skipDuplicates: true,
  });
}

/** Every email here follows a change that has already happened (a password
 *  saved, two-step turned on, a store linked) or a sign-in. A failed queue
 *  never turns that into an error for the owner: it is caught here and
 *  recorded by its kind and status only, never its address or content (no
 *  outbox row exists to name). */
async function guarded(kind: string, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch {
    console.error("[owner-email] not queued", { kind, status: "failed" });
  }
}

/** EM-owner-reset, from Better Auth's sendResetPassword: `url` is its own
 *  link, with its token and expiry. Nobody but an owner gets one. */
export async function queueOwnerReset(userId: string, url: string): Promise<void> {
  await guarded("owner_reset", async () => {
    const o = await ownerOf(userId);
    if (!o) return;
    await queue(o.email, o.store.id, "owner_reset", ownerResetEmail({ email: o.email, resetUrl: url, siteUrl: publicUrl() }));
  });
}

/** EM-owner-password, after Settings, Security saved a new password. */
export async function queueOwnerPassword(userId: string, slug: string, userAgent: string | null, at = new Date()): Promise<void> {
  await guarded("owner_password", async () => {
    const o = await ownerOf(userId);
    if (!o) return;
    const email = ownerPasswordEmail({ name: o.name, email: o.email, at, device: deviceFrom(userAgent).label, slug, siteUrl: publicUrl() });
    await queue(o.email, o.store.id, "owner_password", email);
  });
}

/** EM-2fa-on, once two-step sign-in is confirmed. */
export async function queueTwoStepOn(userId: string, slug: string, at = new Date()): Promise<void> {
  await guarded("owner_2fa_on", async () => {
    const o = await ownerOf(userId);
    if (!o) return;
    await queue(o.email, o.store.id, "owner_2fa_on", twoStepOnEmail({ name: o.name, email: o.email, at, slug, siteUrl: publicUrl() }));
  });
}

/** EM-2fa-off, once two-step sign-in is off. */
export async function queueTwoStepOff(userId: string, slug: string, at = new Date()): Promise<void> {
  await guarded("owner_2fa_off", async () => {
    const o = await ownerOf(userId);
    if (!o) return;
    await queue(o.email, o.store.id, "owner_2fa_off", twoStepOffEmail({ name: o.name, email: o.email, at, slug, siteUrl: publicUrl() }));
  });
}

/** The steps that can complete a sign-in: the password (only for someone
 *  without two-step sign-in: with it on, the session this step makes is
 *  deleted by Better Auth's two-factor plugin while the code is pending), or
 *  the code after it. */
export const SIGN_IN_PATHS = new Set(["/sign-in/email", "/two-factor/verify-totp", "/two-factor/verify-backup-code"]);
const PASSWORD_STEP = "/sign-in/email";

/** Whether a session made on `path` completes a sign-in. */
export async function completesSignIn(path: string | undefined, userId: string): Promise<boolean> {
  if (!path || !SIGN_IN_PATHS.has(path)) return false;
  if (path !== PASSWORD_STEP) return true;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { twoFactorEnabled: true } });
  return !!user && !user.twoFactorEnabled;
}

/**
 * EM-new-signin, after a completed sign-in. A device is its browser and system
 * (as Settings, Security lists it). Every device a person completes a sign-in
 * on is kept (SigninDevice), so a device counts as new the first time it is
 * seen, whatever sessions are live now. The person's very first sign-in gets
 * no email; each later new device is emailed once, ever.
 */
export async function queueNewSignin(session: { userId: string; userAgent?: string | null; createdAt: Date }): Promise<void> {
  await guarded("owner_new_signin", async () => {
    const label = deviceFrom(session.userAgent).label;
    const before = await prisma.signinDevice.count({ where: { userId: session.userId } });
    const added = await prisma.signinDevice.createMany({ data: [{ userId: session.userId, label }], skipDuplicates: true });
    if (added.count === 0 || before === 0) return;
    const o = await ownerOf(session.userId);
    if (!o) return;
    const email = newSigninEmail({ name: o.name, email: o.email, at: session.createdAt, device: label, slug: o.store.slug, siteUrl: publicUrl() });
    await queue(o.email, o.store.id, "owner_new_signin", email, `owner_new_signin:${session.userId}:${label}`);
  });
}

async function storeOwners(storeId: string) {
  const owners = await prisma.storeMember.findMany({ where: { storeId, role: "owner" }, select: { user: { select: { email: true, name: true } } } });
  return owners.map((m) => m.user);
}

/** EM-payfast-linked, to every owner of the store, after a passed check. */
export async function queuePayfastLinked(store: { id: string; slug: string; name: string }, merchantId: string, at: Date): Promise<void> {
  await guarded("payfast_linked", async () => {
    for (const u of await storeOwners(store.id)) {
      const email = payfastLinkedEmail({ name: u.name, storeName: store.name, merchantId, at, slug: store.slug, siteUrl: publicUrl() });
      await queue(u.email, store.id, "payfast_linked", email);
    }
  });
}

/** EM-paystack-linked, to every owner of the store, after a passed check. */
export async function queuePaystackLinked(store: { id: string; slug: string; name: string }, publicKey: string, at: Date): Promise<void> {
  await guarded("paystack_linked", async () => {
    for (const u of await storeOwners(store.id)) {
      const email = paystackLinkedEmail({ name: u.name, storeName: store.name, publicKey, at, slug: store.slug, siteUrl: publicUrl() });
      await queue(u.email, store.id, "paystack_linked", email);
    }
  });
}
