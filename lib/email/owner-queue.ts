// Queues build step 4's owner emails (lib/email/owner-emails.ts) in the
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
} from "@/lib/email/owner-emails";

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

/** EM-owner-reset, from Better Auth's sendResetPassword: `url` is its own
 *  link, with its token and expiry. Nobody but an owner gets one. */
export async function queueOwnerReset(userId: string, url: string): Promise<void> {
  const o = await ownerOf(userId);
  if (!o) return;
  await queue(o.email, o.store.id, "owner_reset", ownerResetEmail({ email: o.email, resetUrl: url, siteUrl: publicUrl() }));
}

/** EM-owner-password, after Settings, Security saved a new password. */
export async function queueOwnerPassword(userId: string, slug: string, userAgent: string | null, at = new Date()): Promise<void> {
  const o = await ownerOf(userId);
  if (!o) return;
  const email = ownerPasswordEmail({ name: o.name, email: o.email, at, device: deviceFrom(userAgent).label, slug, siteUrl: publicUrl() });
  await queue(o.email, o.store.id, "owner_password", email);
}

/** The marker the 2fa-on email carries: which device turned it on, so that
 *  device's next sign-in isn't called new. */
const twoStepOnKey = (userId: string, label: string, at: Date) => `owner_2fa_on:${userId}:${label}:${at.getTime()}`;

/** EM-2fa-on, once two-step sign-in is confirmed. */
export async function queueTwoStepOn(userId: string, slug: string, userAgent: string | null, at = new Date()): Promise<void> {
  const o = await ownerOf(userId);
  if (!o) return;
  const label = deviceFrom(userAgent).label;
  await queue(o.email, o.store.id, "owner_2fa_on", twoStepOnEmail({ name: o.name, email: o.email, at, slug, siteUrl: publicUrl() }), twoStepOnKey(userId, label, at));
}

/** EM-2fa-off, once two-step sign-in is off. */
export async function queueTwoStepOff(userId: string, slug: string, at = new Date()): Promise<void> {
  const o = await ownerOf(userId);
  if (!o) return;
  await queue(o.email, o.store.id, "owner_2fa_off", twoStepOffEmail({ name: o.name, email: o.email, at, slug, siteUrl: publicUrl() }));
}

/** The sign-in steps that make a session: the password, or the code after it. */
export const SIGN_IN_PATHS = new Set(["/sign-in/email", "/two-factor/verify-totp", "/two-factor/verify-backup-code"]);

/**
 * EM-new-signin, when a sign-in made a session. A device is its browser and
 * system (as Settings, Security lists it). It counts as new when none of the
 * person's other sessions is on it, the person has signed in before (their
 * very first device gets no email), and it isn't the device that turned
 * two-step sign-in on. Each new device is emailed once, ever.
 */
export async function queueNewSignin(session: { id: string; userId: string; userAgent?: string | null; createdAt: Date }): Promise<void> {
  const o = await ownerOf(session.userId);
  if (!o) return;
  const label = deviceFrom(session.userAgent).label;
  const others = await prisma.session.findMany({ where: { userId: session.userId, NOT: { id: session.id } }, select: { userAgent: true } });
  if (others.length === 0) return;
  if (others.some((s) => deviceFrom(s.userAgent).label === label)) return;
  const turnedOnHere = await prisma.emailOutbox.findFirst({
    where: { kind: "owner_2fa_on", dedupeKey: { startsWith: `owner_2fa_on:${session.userId}:${label}:` } },
    select: { id: true },
  });
  if (turnedOnHere) return;
  const email = newSigninEmail({ name: o.name, email: o.email, at: session.createdAt, device: label, slug: o.store.slug, siteUrl: publicUrl() });
  await queue(o.email, o.store.id, "owner_new_signin", email, `owner_new_signin:${session.userId}:${label}`);
}

async function storeOwners(storeId: string) {
  const owners = await prisma.storeMember.findMany({ where: { storeId, role: "owner" }, select: { user: { select: { email: true, name: true } } } });
  return owners.map((m) => m.user);
}

/** EM-payfast-linked, to every owner of the store, after a passed check. */
export async function queuePayfastLinked(store: { id: string; slug: string; name: string }, merchantId: string, at: Date): Promise<void> {
  for (const u of await storeOwners(store.id)) {
    const email = payfastLinkedEmail({ name: u.name, storeName: store.name, merchantId, at, slug: store.slug, siteUrl: publicUrl() });
    await queue(u.email, store.id, "payfast_linked", email);
  }
}

/** EM-paystack-linked, to every owner of the store, after a passed check. */
export async function queuePaystackLinked(store: { id: string; slug: string; name: string }, publicKey: string, at: Date): Promise<void> {
  for (const u of await storeOwners(store.id)) {
    const email = paystackLinkedEmail({ name: u.name, storeName: store.name, publicKey, at, slug: store.slug, siteUrl: publicUrl() });
    await queue(u.email, store.id, "paystack_linked", email);
  }
}
