// Who is signed in, and what they may touch. Every Kgosi page and server
// action that reads or changes store data goes through these guards.
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createHash, randomBytes } from "node:crypto";
import { auth } from "@/lib/kgosi-auth";
import { prisma } from "@/lib/db";
import { isStaging } from "@/lib/env";
import { recordAudit } from "@/lib/crm/audit";

export type PlatformRole = "kgosi_admin" | "member";
export type StoreRole = "owner" | "staff";

export interface Viewer {
  id: string;
  email: string;
  name: string;
  role: PlatformRole;
}

/** A sign-in lasts at most this long, however often it is used. Better Auth
 *  keeps extending a session that is in use, so a stolen session cookie would
 *  otherwise work for as long as someone keeps using it. */
export const MAX_SESSION_AGE_MS = 30 * 86_400_000;

export async function getViewer(): Promise<Viewer | null> {
  return viewerFromHeaders(await headers());
}

/** The signed-in person for a request's headers, checked against the session
 *  row (middleware.ts uses it for the Kgosi CRM gate). */
export async function viewerFromHeaders(requestHeaders: Headers): Promise<Viewer | null> {
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const s = (session as { session?: { id?: string; createdAt?: Date | string } }).session;
  // A start date that is missing or can't be read counts as too old (fails closed). The
  // database caps every session at the same 30 days too (migration
  // 20261213120000_sign_in_protection); this check ends it for good.
  if (s?.id && !(Date.now() - new Date(s.createdAt ?? Number.NaN).getTime() <= MAX_SESSION_AGE_MS)) {
    // Too old: end it for good, so the person signs in again.
    await prisma.session.deleteMany({ where: { id: s.id } });
    return null;
  }
  const u = session.user as { id: string; email: string; name: string; role?: string | null };
  return { id: u.id, email: u.email.toLowerCase(), name: u.name, role: u.role === "kgosi_admin" ? "kgosi_admin" : "member" };
}

/** Only same-site paths, so a sign-in link can't bounce people elsewhere. */
export function safeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || next.length > 2000 || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  // Tabs and other control characters are dropped by browsers, so "/\t/evil.com"
  // would become "//evil.com". Refuse any of them.
  if (/[\u0000-\u001f\u007f]/.test(next)) return fallback;
  try {
    // Resolve against a made-up origin: anything that leaves it isn't a path here.
    const here = new URL("https://kgosi.invalid");
    if (new URL(next, here).origin !== here.origin) return fallback;
  } catch {
    return fallback;
  }
  return next;
}

export async function requireViewer(nextPath: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(`/signin?next=${encodeURIComponent(safeNext(nextPath))}`);
  return viewer;
}

/** Kgosi team only. Anyone else, signed out included, gets a plain 404, so the
 *  CRM isn't advertised and doesn't bounce visitors to a sign-in page. Staff
 *  sign in at /signin (its own address) first. */
export async function requireAdmin(_nextPath = "/crm"): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "kgosi_admin") notFound();
  return viewer;
}

/** Who may claim the Kgosi admin role on staging: the comma-separated emails
 *  in KGOSI_ADMIN_EMAILS. When it isn't set, anyone signed in past the staging
 *  door may, as before. Sign-up doesn't confirm email addresses yet, so whoever
 *  is listed should register their account before the list is set. */
export function adminClaimAllowed(email: string): boolean {
  const allowed = (process.env.KGOSI_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allowed.length === 0 || allowed.includes(email.trim().toLowerCase());
}

/** On staging only, the first signed-in person may claim the Kgosi admin role
 *  while nobody holds it, if KGOSI_ADMIN_EMAILS allows their email. Production
 *  never offers this. */
export async function adminClaimOpen(email: string): Promise<boolean> {
  if (!isStaging() || !adminClaimAllowed(email)) return false;
  const admins = await prisma.user.count({ where: { role: "kgosi_admin" } });
  return admins === 0;
}

/** Any fixed number; it only has to match between claims. */
const ADMIN_CLAIM_LOCK = 4_710_001;

export async function claimAdmin(viewer: Viewer, requestHeaders?: Headers | null): Promise<boolean> {
  if (!isStaging() || !adminClaimAllowed(viewer.email)) return false;
  return prisma.$transaction(async (tx) => {
    // One claim at a time: two people pressing Claim together can't both win.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADMIN_CLAIM_LOCK})`;
    const admins = await tx.user.count({ where: { role: "kgosi_admin" } });
    if (admins > 0) return false;
    await tx.user.update({ where: { id: viewer.id }, data: { role: "kgosi_admin" } });
    await recordAudit(tx, {
      actor: { id: viewer.id, name: viewer.name?.trim() || viewer.email, role: "kgosi_admin" },
      action: "admin.claimed",
      item: viewer.email,
      before: "Member",
      after: "Kgosi admin",
      headers: requestHeaders,
    });
    return true;
  });
}

export interface StoreAccess {
  viewer: Viewer;
  role: StoreRole;
  store: NonNullable<Awaited<ReturnType<typeof loadStore>>>;
}

function loadStore(slug: string) {
  return prisma.store.findUnique({ where: { slug }, include: { subscription: true } });
}

/** Where a signed-out visitor comes back to: `path` when it is one of this
 *  store's dashboard pages, else the store's overview. */
export function storePagePath(slug: string, path?: string): string {
  const home = `/dashboard/${slug}`;
  if (!path) return home;
  const next = safeNext(path, home);
  // Check the resolved path, so "/dashboard/<slug>/../.." can't step out.
  const { pathname } = new URL(next, "https://kgosi.invalid");
  return pathname === home || pathname.startsWith(`${home}/`) ? next : home;
}

/** The signed-in person must be an owner (or staff, where allowed) of this
 *  store. Anyone else, the Kgosi team included, gets a 404. `path` is the page
 *  being opened, so signing in comes back to it rather than the overview. */
export async function requireStoreAccess(
  slug: string,
  allowed: StoreRole[] = ["owner", "staff"],
  path?: string,
  opts: { allowDraft?: boolean } = {},
): Promise<StoreAccess> {
  const viewer = await requireViewer(storePagePath(slug, path));
  const store = await loadStore(slug);
  if (!store) notFound();
  const member = await prisma.storeMember.findUnique({
    where: { storeId_userId: { storeId: store.id, userId: viewer.id } },
  });
  if (!member) notFound();
  const role: StoreRole = member.role === "owner" ? "owner" : "staff";
  if (!allowed.includes(role)) notFound();
  // A store still in sign-up has no dashboard yet: its owner goes back to
  // the step that names it. Its plan page stays open (allowDraft), so an
  // owner whose card is on can always cancel before the first charge.
  if (store.status === "setup" && !opts.allowDraft) redirect("/signup/store");
  return { viewer, role, store };
}

// ------------------------------------------------------------ claim links --

/** Verification.identifier prefix for a store's claim link (the CRM history reads it). */
export const CLAIM_PREFIX = "store-claim:";
const CLAIM_DAYS = 7;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** A one-time link the Kgosi team gives a new owner. Only its hash is kept. */
export async function newClaimToken(storeId: string, db: Pick<typeof prisma, "verification"> = prisma): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  await db.verification.deleteMany({ where: { identifier: CLAIM_PREFIX + storeId } });
  await db.verification.create({
    data: {
      id: randomBytes(12).toString("hex"),
      identifier: CLAIM_PREFIX + storeId,
      value: hashToken(token),
      expiresAt: new Date(Date.now() + CLAIM_DAYS * 86_400_000),
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  });
  return `${storeId}.${token}`;
}

export type ClaimResult = { ok: true; slug: string } | { ok: false; reason: "invalid" | "expired" | "wrong_email" | "taken" };

/** Makes the signed-in person the store's owner, if the link is valid and was
 *  made for their email address. */
export async function redeemClaim(viewer: Viewer, raw: string): Promise<ClaimResult> {
  const dot = raw.indexOf(".");
  if (dot < 1) return { ok: false, reason: "invalid" };
  const storeId = raw.slice(0, dot);
  const token = raw.slice(dot + 1);
  const row = await prisma.verification.findFirst({ where: { identifier: CLAIM_PREFIX + storeId } });
  if (!row || row.value !== hashToken(token)) return { ok: false, reason: "invalid" };
  if (row.expiresAt.getTime() < Date.now()) return { ok: false, reason: "expired" };
  const store = await prisma.store.findUnique({ where: { id: storeId } });
  if (!store) return { ok: false, reason: "invalid" };
  if (!store.pendingOwnerEmail || store.pendingOwnerEmail.toLowerCase() !== viewer.email) {
    return { ok: false, reason: "wrong_email" };
  }
  const owners = await prisma.storeMember.count({ where: { storeId, role: "owner" } });
  if (owners > 0) return { ok: false, reason: "taken" };
  await prisma.$transaction([
    prisma.storeMember.create({ data: { storeId, userId: viewer.id, role: "owner" } }),
    prisma.store.update({ where: { id: storeId }, data: { pendingOwnerEmail: null } }),
    prisma.verification.delete({ where: { id: row.id } }),
  ]);
  return { ok: true, slug: store.slug };
}
