// Shopper accounts, separate for each store (build step 7). Server only.
//
// The session API the account pages use:
//   getShopper(slug)                 the signed-in shopper of this store, or null
//   requireShopper(slug, next?)      the same, or a redirect to GR-signin
//   createShopper(slug, input, hdrs) GR-signup: "Check your email to finish";
//                                    after the answer, a new email gets an
//                                    unconfirmed account and EM-shop-confirm, an
//                                    existing one EM-shop-registered (nothing made)
//   confirmShopper(slug, token)      the confirmation link: confirms, signs in,
//                                    sends EM-welcome (then GR-signup-done)
//   signIn(slug, input, hdrs)        GR-signin
//   signOut(slug)                    ends this browser's session (then GR-signedout)
//   requestShopperReset(slug, email, hdrs)          GR-forgot's "Send reset link"
//   resetShopperPassword(slug, token, next, again, hdrs)  GR-reset's "Save new password"
//   setShopperPassword(shopper, plain)  for GR-password: saves a new password,
//                                    ends every session, signs this browser in
//   endShopperSessions(shopperId)    signs the shopper out everywhere
// Lower-level, for tests and tools: shopperForToken, startShopperSession,
// resetTokenShopper, accountStore.
//
// Security (OWASP ASVS L2):
// - A shopper is never a Better Auth user: owners and the Kgosi team sign in
//   with lib/kgosi-auth.ts (the User table and its own cookie); shoppers have
//   their own table, their own session rows and their own cookie. Neither
//   session is ever read as the other.
// - Sessions: 32 random bytes in an HttpOnly, SameSite=Lax cookie (Secure in
//   production) whose Path is /<store>, so the browser never even sends one
//   store's cookie to another store. Only the token's SHA-256 is stored, with
//   the store it belongs to, and every read checks that store against the
//   page's own. A new token on every sign-in; deleted on sign-out; every
//   session ends when the password changes. 30 days at most, and 7 days
//   without a visit ends it sooner.
// - Passwords: bcrypt through lib/auth.ts (the repo's one hash). Lengths as
//   approved 29 Dec: 12 on GR-signup and GR-reset, 128 at most.
// - Sign-up, sign-in and forgot-password answer the same whether or not the
//   email has an account here. Sign-up hashes first and, like forgot, does
//   its lookup, its rows and its email after the answer is sent; an unknown
//   email at sign-in still costs one bcrypt compare. An unconfirmed account
//   gets the same wrong-details line as a wrong password.
// - Confirmation links: 32 random bytes, stored hashed, 24 hours, used once,
//   tied to the store and the shopper; a new one replaces any older one. Limits
//   per IP, per store and per email; ten wrong passwords for one email in 15
//   minutes lock it (lib/login-guard.ts, with a key that includes the store).
// - Reset links: 32 random bytes, stored hashed, 30 minutes, used once, tied
//   to the store and the shopper; a new link replaces any older one.
// - Nothing here logs an email, a password, a token or a hash.
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { clearFailures, isLocked, releaseTry, reserveTry } from "@/lib/login-guard";
import { clientIp, hit, rateLimitEnabled, type Limit } from "@/lib/rate-limit";
import { publicUrl } from "@/lib/secret";
import { isAccountKind } from "@/lib/shop/account-kinds";
import { joinListFromAccount } from "@/lib/shop/subscribers";
import { safeEmail } from "@/lib/shop/theme";
import { confirmPath, forgotPath, resetPath, signinPath } from "@/lib/shop/shopper-paths";
import { shopConfirmEmail, shopRegisteredEmail, shopResetEmail, welcomeEmail } from "@/lib/email/shopper-emails";
import type { RenderedEmail } from "@/lib/email/frame";
import {
  MAX_EMAIL,
  MAX_NAME,
  MAX_PASSWORD,
  RESET_MIN_PASSWORD,
  SHOPPER_ERRORS,
  SIGNUP_MIN_PASSWORD,
  looksLikeEmail,
  type ResetErrors,
  type SigninErrors,
  type SignupErrors,
} from "@/lib/shop/shopper-words";

export const SHOPPER_COOKIE = "kgosi_shopper";
export const SESSION_MAX_MS = 30 * 24 * 3_600_000;
export const SESSION_IDLE_MS = 7 * 24 * 3_600_000;
/** lastSeenAt is written at most this often. */
export const TOUCH_EVERY_MS = 5 * 60_000;
/** EM-shop-reset: "The link works for 30 minutes and only once." */
export const RESET_TTL_MS = 30 * 60_000;
/** EM-shop-confirm: "The link works for 24 hours and only once." */
export const CONFIRM_TTL_MS = 24 * 3_600_000;

export const SHOPPER_LIMITS = {
  signinPerIp: { limit: 30, windowMs: 15 * 60_000 },
  signinPerStore: { limit: 600, windowMs: 15 * 60_000 },
  signupPerIp: { limit: 20, windowMs: 60 * 60_000 },
  signupPerStore: { limit: 300, windowMs: 60 * 60_000 },
  /** Sign-up emails to one address in one store: more asks still read as sent. */
  signupPerEmail: { limit: 3, windowMs: 15 * 60_000 },
  forgotPerIp: { limit: 10, windowMs: 15 * 60_000 },
  forgotPerStore: { limit: 200, windowMs: 15 * 60_000 },
  /** Reset emails to one address in one store: more asks still read as sent. */
  forgotPerEmail: { limit: 3, windowMs: 15 * 60_000 },
  resetPerIp: { limit: 10, windowMs: 15 * 60_000 },
  resetPerStore: { limit: 200, windowMs: 15 * 60_000 },
} satisfies Record<string, Limit>;

/** What the account pages get: never the password hash. */
export interface ShopperView {
  id: string;
  storeId: string;
  email: string;
  firstName: string;
  lastName: string;
  newsOptIn: boolean;
  backInStockOptIn: boolean;
  phone: string | null;
  createdAt: Date;
}

export const VIEW = { id: true, storeId: true, email: true, firstName: true, lastName: true, newsOptIn: true, backInStockOptIn: true, phone: true, createdAt: true } as const;

/** A store whose shoppers can have accounts: open, and a kind with drawn
 *  account screens (Grocery). */
export interface AccountStore {
  id: string;
  slug: string;
  name: string;
  kind: string;
  /** The store's contact email when it is a well-formed address, else null. */
  contactEmail: string | null;
}

export async function accountStore(slug: string): Promise<AccountStore | null> {
  if (typeof slug !== "string" || slug.length > 64) return null;
  const s = await prisma.store.findUnique({ where: { slug }, select: { id: true, slug: true, name: true, kind: true, status: true, contactEmail: true } });
  if (!s || s.status !== "open" || !isAccountKind(s.kind)) return null;
  return { id: s.id, slug: s.slug, name: s.name, kind: s.kind, contactEmail: safeEmail(s.contactEmail) };
}

// ─────────────────────────── tokens and cookies ───────────────────────────

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** A token as we make them (43 base64url characters); anything else is refused unread. */
export function cleanToken(raw: unknown): string | null {
  return typeof raw === "string" && /^[A-Za-z0-9_-]{43}$/.test(raw) ? raw : null;
}

export function sessionCookie(slug: string, token: string, env: NodeJS.ProcessEnv = process.env) {
  return {
    name: SHOPPER_COOKIE,
    value: token,
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: `/${slug}`,
    maxAge: Math.floor(SESSION_MAX_MS / 1000),
  };
}

async function setCookie(slug: string, token: string) {
  (await cookies()).set(sessionCookie(slug, token));
}

async function clearCookie(slug: string) {
  (await cookies()).set({ ...sessionCookie(slug, ""), maxAge: 0 });
}

async function readCookie(): Promise<string | null> {
  return cleanToken((await cookies()).get(SHOPPER_COOKIE)?.value);
}

// ─────────────────────────── sessions ───────────────────────────

/** Makes a session row and returns the token for the cookie. */
export async function startShopperSession(shopper: { id: string; storeId: string }, now = new Date()): Promise<string> {
  const token = newToken();
  await prisma.shopperSession.create({
    data: { tokenHash: hashToken(token), shopperId: shopper.id, storeId: shopper.storeId, createdAt: now, lastSeenAt: now, expiresAt: new Date(now.getTime() + SESSION_MAX_MS) },
  });
  return token;
}

/**
 * The shopper a session token opens in this store, or null: unknown, past
 * 30 days, idle for 7, or made in another store (the row's store and the
 * shopper's own store must both be this one).
 */
export async function shopperForToken(storeId: string, token: string | null, now = new Date()): Promise<ShopperView | null> {
  const clean = cleanToken(token);
  if (!clean) return null;
  const row = await prisma.shopperSession.findUnique({
    where: { tokenHash: hashToken(clean) },
    select: { id: true, storeId: true, expiresAt: true, lastSeenAt: true, shopper: { select: VIEW } },
  });
  if (!row || row.storeId !== storeId || row.shopper.storeId !== storeId) return null;
  if (row.expiresAt <= now || now.getTime() - row.lastSeenAt.getTime() > SESSION_IDLE_MS) {
    await prisma.shopperSession.deleteMany({ where: { id: row.id } });
    return null;
  }
  if (now.getTime() - row.lastSeenAt.getTime() > TOUCH_EVERY_MS) {
    await prisma.shopperSession.updateMany({ where: { id: row.id }, data: { lastSeenAt: now } });
  }
  return row.shopper;
}

/** The signed-in shopper of this store, or null. */
export async function getShopper(slug: string): Promise<ShopperView | null> {
  const store = await accountStore(slug);
  if (!store) return null;
  return shopperForToken(store.id, await readCookie());
}

/** The signed-in shopper, or a redirect to GR-signin that comes back to `next`. */
export async function requireShopper(slug: string, next?: string): Promise<ShopperView> {
  const shopper = await getShopper(slug);
  if (!shopper) redirect(signinPath(slug, next));
  return shopper;
}

/** Deletes this shopper's expired or idle sessions and spent or expired reset
 *  links (run at sign-in; expired rows met on use are deleted there too). */
export async function sweepShopper(shopperId: string, now = new Date()): Promise<void> {
  await prisma.$transaction([
    prisma.shopperSession.deleteMany({ where: { shopperId, OR: [{ expiresAt: { lte: now } }, { lastSeenAt: { lt: new Date(now.getTime() - SESSION_IDLE_MS) } }] } }),
    prisma.shopperResetToken.deleteMany({ where: { shopperId, OR: [{ expiresAt: { lte: now } }, { usedAt: { not: null } }] } }),
  ]);
}

/** Signs the shopper out everywhere (password changed, account deleted). */
export async function endShopperSessions(shopperId: string): Promise<void> {
  await prisma.shopperSession.deleteMany({ where: { shopperId } });
}

/** Ends this browser's session in this store, and clears the cookie. */
export async function signOut(slug: string): Promise<void> {
  // The cookie's Path is the slug, so only a well-formed one is used.
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,64}$/.test(slug)) return;
  const token = await readCookie();
  if (token) await prisma.shopperSession.deleteMany({ where: { tokenHash: hashToken(token) } });
  await clearCookie(slug);
}

// ─────────────────────────── limits ───────────────────────────

function allowed(key: string, limit: Limit): boolean {
  return !rateLimitEnabled() || hit(key, limit).ok;
}

/** The login guard's key: the store and the email, hashed. */
export function shopperLoginKey(storeId: string, email: string): string {
  return createHash("sha256").update(`kgosi-shopper-login:${storeId}:${email}`).digest("hex");
}

const text = (v: unknown) => (typeof v === "string" ? v : "");
const normEmail = (v: unknown) => text(v).trim().toLowerCase();

// A real bcrypt hash of a random string, so a sign-in for an unknown email
// takes as long as one for a real account.
let dummyHash: Promise<string> | null = null;
function timingHash(): Promise<string> {
  dummyHash ??= hashPassword(newToken());
  return dummyHash;
}

// ─────────────────────────── emails ───────────────────────────

/** Puts one shopper email in the outbox. `replyTo` must already be checked
 *  (safeEmail); null leaves Reply-To out. */
export async function queueShopperEmail(to: string, storeId: string, kind: string, email: RenderedEmail, replyTo: string | null = null): Promise<void> {
  try {
    await prisma.emailOutbox.create({ data: { to, storeId, kind, subject: email.subject, body: email.text, html: email.html, replyTo } });
  } catch {
    // The account change has already happened; a lost email never turns it into an error.
    console.error("[shopper-email] not queued", { kind, status: "failed" });
  }
}

// ─────────────────────────── sign-up ───────────────────────────

export interface SignupInput {
  firstName: unknown;
  lastName: unknown;
  email: unknown;
  password: unknown;
  news?: unknown;
}

export type AccountResult<E> = { ok: true; shopper: ShopperView } | { ok: false; errors: E };

export function signupErrors(i: { firstName: string; lastName: string; email: string; password: string }): SignupErrors {
  const e: SignupErrors = {};
  if (i.firstName.length > MAX_NAME) e.firstName = SHOPPER_ERRORS.tooLong;
  else if (!i.firstName) e.firstName = SHOPPER_ERRORS.name;
  if (i.lastName.length > MAX_NAME) e.lastName = SHOPPER_ERRORS.tooLong;
  else if (!i.lastName) e.lastName = SHOPPER_ERRORS.name;
  if (i.email.length > MAX_EMAIL) e.email = SHOPPER_ERRORS.tooLong;
  else if (!looksLikeEmail(i.email)) e.email = SHOPPER_ERRORS.badEmail;
  if (i.password.length > MAX_PASSWORD) e.password = SHOPPER_ERRORS.tooLong;
  else if (i.password.length < SIGNUP_MIN_PASSWORD) e.password = SHOPPER_ERRORS.signupShort;
  return e;
}

export type SignupResult = { ok: true; email: string } | { ok: false; errors: SignupErrors };

/** GR-signup's "Create account". The same answer ("Check your email to
 *  finish") and the same work before it for a new and an existing email: the
 *  hash, then everything else after the answer is sent (sendSignupEmail). */
export async function createShopper(slug: string, input: SignupInput, headers: Headers, now = new Date()): Promise<SignupResult> {
  const store = await accountStore(slug);
  if (!store) return { ok: false, errors: { form: SHOPPER_ERRORS.tooMany } };
  const fields = { firstName: text(input.firstName).trim(), lastName: text(input.lastName).trim(), email: normEmail(input.email), password: text(input.password) };
  const errors = signupErrors(fields);
  if (Object.keys(errors).length) return { ok: false, errors };
  if (!allowed(`shopper-signup:${clientIp(headers)}`, SHOPPER_LIMITS.signupPerIp) || !allowed(`shopper-signup-store:${store.id}`, SHOPPER_LIMITS.signupPerStore)) {
    return { ok: false, errors: { form: SHOPPER_ERRORS.tooMany } };
  }
  // Hashed first, on both paths.
  const passwordHash = await hashPassword(fields.password);
  const news = input.news === "on" || input.news === true;
  // Nobody is signed in by sign-up: any token this browser held is dropped.
  await dropOldSession();
  const signup = { email: fields.email, firstName: fields.firstName, lastName: fields.lastName, passwordHash, newsOptIn: news };
  await later(() => sendSignupEmail(store, signup, now));
  return { ok: true, email: fields.email };
}

export interface PendingSignup {
  email: string;
  firstName: string;
  lastName: string;
  passwordHash: string;
  newsOptIn: boolean;
}

const base = () => publicUrl().replace(/\/+$/, "");

/** The deferred half of "Create account": a new email gets an unconfirmed
 *  account and EM-shop-confirm; an unconfirmed one gets EM-shop-confirm again
 *  (nothing else changes); a confirmed one gets EM-shop-registered and nothing
 *  is made or changed. */
export async function sendSignupEmail(store: AccountStore, p: PendingSignup, now = new Date()): Promise<void> {
  if (!allowed(`shopper-signup-email:${store.id}:${p.email}`, SHOPPER_LIMITS.signupPerEmail)) return;
  let shopper = await prisma.shopper.findUnique({ where: { storeId_email: { storeId: store.id, email: p.email } }, select: { id: true, confirmedAt: true } });
  if (!shopper) {
    try {
      shopper = await prisma.shopper.create({ data: { storeId: store.id, ...p }, select: { id: true, confirmedAt: true } });
    } catch (err) {
      if ((err as { code?: string }).code !== "P2002") throw err;
      // Made by a sign-up at the same moment: answer as for an existing one.
      shopper = await prisma.shopper.findUniqueOrThrow({ where: { storeId_email: { storeId: store.id, email: p.email } }, select: { id: true, confirmedAt: true } });
    }
  }
  if (shopper.confirmedAt) {
    await queueShopperEmail(p.email, store.id, "shopper_registered", shopRegisteredEmail({ storeName: store.name, email: p.email, signinUrl: `${base()}${signinPath(store.slug)}`, resetUrl: `${base()}${forgotPath(store.slug)}` }, publicUrl()));
    return;
  }
  const token = newToken();
  await prisma.$transaction([
    // A new link replaces any older one.
    prisma.shopperConfirmToken.deleteMany({ where: { shopperId: shopper.id } }),
    prisma.shopperConfirmToken.create({ data: { tokenHash: hashToken(token), shopperId: shopper.id, storeId: store.id, expiresAt: new Date(now.getTime() + CONFIRM_TTL_MS), createdAt: now } }),
  ]);
  await queueShopperEmail(p.email, store.id, "shopper_confirm", shopConfirmEmail({ storeName: store.name, email: p.email, confirmUrl: `${base()}${confirmPath(store.slug, token)}` }, publicUrl()));
}

export type ConfirmResult = { ok: true; shopper: ShopperView } | { ok: false };

/** The confirmation link: used once, in its 24 hours, in its own store only.
 *  Confirms the account, signs this browser in with a new session and sends
 *  EM-welcome. */
export async function confirmShopper(slug: string, rawToken: unknown, now = new Date()): Promise<ConfirmResult> {
  const store = await accountStore(slug);
  const token = cleanToken(rawToken);
  if (!store || !token) return { ok: false };
  const row = await prisma.shopperConfirmToken.findUnique({ where: { tokenHash: hashToken(token) }, select: { id: true, storeId: true, shopperId: true, expiresAt: true, usedAt: true, shopper: { select: { storeId: true } } } });
  if (!row || row.storeId !== store.id || row.shopper.storeId !== store.id) return { ok: false };
  if (row.usedAt || row.expiresAt <= now) {
    await prisma.shopperConfirmToken.deleteMany({ where: { id: row.id } });
    return { ok: false };
  }
  // Used once: only the update that marks it used goes on.
  const used = await prisma.shopperConfirmToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: now } });
  if (used.count !== 1) return { ok: false };
  const shopper = await prisma.shopper.update({ where: { id: row.shopperId }, data: { confirmedAt: now }, select: VIEW });
  await prisma.shopperConfirmToken.deleteMany({ where: { shopperId: shopper.id } });
  await dropOldSession();
  await setCookie(store.slug, await startShopperSession(shopper, now));
  // The news box (ticked at sign-up) joins the store's own list once the
  // mailbox is proven, as its list form does: never undoing an unsubscribe.
  if (shopper.newsOptIn) await joinListFromAccount(store.id, shopper.email);
  // EM-welcome's "Reply to this email" reaches the store when it has a contact email.
  await queueShopperEmail(shopper.email, store.id, "shopper_welcome", welcomeEmail({ storeName: store.name, firstName: shopper.firstName, email: shopper.email, shopUrl: `${base()}/${store.slug}` }, publicUrl()), store.contactEmail);
  return { ok: true, shopper };
}

async function dropOldSession(): Promise<void> {
  const old = await readCookie();
  if (old) await prisma.shopperSession.deleteMany({ where: { tokenHash: hashToken(old) } });
}

// ─────────────────────────── sign-in ───────────────────────────

/** GR-signin's "Sign in". The same answer for an unknown email and a wrong password. */
export async function signIn(slug: string, input: { email: unknown; password: unknown }, headers: Headers): Promise<AccountResult<SigninErrors>> {
  const wrong = { ok: false as const, errors: { form: SHOPPER_ERRORS.wrongDetails } };
  const many = { ok: false as const, errors: { form: SHOPPER_ERRORS.tooMany } };
  const store = await accountStore(slug);
  if (!store) return wrong;
  const email = normEmail(input.email);
  const password = text(input.password);
  if (email.length > MAX_EMAIL) return { ok: false, errors: { email: SHOPPER_ERRORS.tooLong } };
  if (password.length > MAX_PASSWORD) return { ok: false, errors: { password: SHOPPER_ERRORS.tooLong } };
  if (!email || !password) return wrong;
  if (!allowed(`shopper-signin:${clientIp(headers)}`, SHOPPER_LIMITS.signinPerIp) || !allowed(`shopper-signin-store:${store.id}`, SHOPPER_LIMITS.signinPerStore)) return many;
  const key = shopperLoginKey(store.id, email);
  let place: boolean;
  try {
    place = await reserveTry(key);
  } catch {
    place = false;
  }
  if (!place) return many;
  const row = await prisma.shopper.findUnique({ where: { storeId_email: { storeId: store.id, email } }, select: { ...VIEW, passwordHash: true, confirmedAt: true } });
  const good = await verifyPassword(password, row?.passwordHash ?? (await timingHash()));
  // An unconfirmed account answers as a wrong password (no enumeration).
  if (!row || !good || !row.confirmedAt) return wrong; // the place stays taken: a failure
  await releaseTry(key);
  await clearFailures(key);
  const { passwordHash: _hash, confirmedAt: _at, ...shopper } = row;
  void _hash;
  void _at;
  // A new token on every sign-in: any token the browser had before is dropped.
  await dropOldSession();
  await sweepShopper(shopper.id, new Date());
  await setCookie(store.slug, await startShopperSession(shopper));
  return { ok: true, shopper };
}

/** For tests: is this email locked in this store? */
export async function shopperLocked(storeId: string, email: string): Promise<boolean> {
  return isLocked(shopperLoginKey(storeId, normEmail(email)));
}

// ─────────────────────────── forgot and reset ───────────────────────────

export type ForgotResult = { ok: true; email: string } | { ok: false; error: string };

/** GR-forgot's "Send reset link" and GR-forgot-sent's "Send it again". Reads
 *  as sent whether or not the email has an account here. */
export async function requestShopperReset(slug: string, rawEmail: unknown, headers: Headers, now = new Date()): Promise<ForgotResult> {
  const email = normEmail(rawEmail);
  if (email.length > MAX_EMAIL) return { ok: false, error: SHOPPER_ERRORS.tooLong };
  if (!looksLikeEmail(email)) return { ok: false, error: SHOPPER_ERRORS.badEmail };
  const store = await accountStore(slug);
  if (!store) return { ok: true, email };
  if (!allowed(`shopper-forgot:${clientIp(headers)}`, SHOPPER_LIMITS.forgotPerIp) || !allowed(`shopper-forgot-store:${store.id}`, SHOPPER_LIMITS.forgotPerStore)) {
    return { ok: false, error: SHOPPER_ERRORS.tooMany };
  }
  // Both paths answer at once and do the same work after the answer is sent:
  // the lookup, the link and the email never change how long the answer takes.
  const work = () => sendResetLink(store, email, now);
  await later(work);
  return { ok: true, email };
}

/** Runs work after the response is sent; outside a request (tests, tools) it runs now. */
export async function later(work: () => Promise<void>): Promise<void> {
  const safe = async () => {
    try {
      await work();
    } catch {
      console.error("[shopper-email] not sent", { status: "failed" });
    }
  };
  try {
    after(safe);
  } catch {
    await safe();
  }
}

/** The deferred half of "Send reset link": the per-email cap, the lookup, the link and EM-shop-reset. */
export async function sendResetLink(store: AccountStore, email: string, now = new Date()): Promise<void> {
  if (!allowed(`shopper-forgot-email:${store.id}:${email}`, SHOPPER_LIMITS.forgotPerEmail)) return;
  const shopper = await prisma.shopper.findUnique({ where: { storeId_email: { storeId: store.id, email } }, select: { id: true, email: true } });
  if (!shopper) return;
  const token = newToken();
  await prisma.$transaction([
    // A new link replaces any older one.
    prisma.shopperResetToken.deleteMany({ where: { shopperId: shopper.id } }),
    prisma.shopperResetToken.create({ data: { tokenHash: hashToken(token), shopperId: shopper.id, storeId: store.id, expiresAt: new Date(now.getTime() + RESET_TTL_MS), createdAt: now } }),
  ]);
  const url = `${base()}${resetPath(store.slug, token)}`;
  await queueShopperEmail(shopper.email, store.id, "shopper_reset", shopResetEmail({ storeName: store.name, email: shopper.email, resetUrl: url }, publicUrl()));
}

/** The shopper a reset token is for, in this store, while it is unused and in its 30 minutes. */
export async function resetTokenShopper(storeId: string, rawToken: unknown, now = new Date()): Promise<{ tokenId: string; shopperId: string } | null> {
  const token = cleanToken(rawToken);
  if (!token) return null;
  const row = await prisma.shopperResetToken.findUnique({ where: { tokenHash: hashToken(token) }, select: { id: true, storeId: true, shopperId: true, expiresAt: true, usedAt: true, shopper: { select: { storeId: true } } } });
  if (!row || row.storeId !== storeId || row.shopper.storeId !== storeId) return null;
  if (row.usedAt || row.expiresAt <= now) {
    await prisma.shopperResetToken.deleteMany({ where: { id: row.id } });
    return null;
  }
  return { tokenId: row.id, shopperId: row.shopperId };
}

export function resetErrors(next: string, again: string): ResetErrors {
  const e: ResetErrors = {};
  if (next.length > MAX_PASSWORD) e.next = SHOPPER_ERRORS.tooLong;
  else if (next.length < RESET_MIN_PASSWORD) e.next = SHOPPER_ERRORS.resetShort;
  if (!e.next && again !== next) e.again = SHOPPER_ERRORS.noMatch;
  return e;
}

export type ResetResult = { ok: true } | { ok: false; errors: ResetErrors } | { ok: false; expired: true };

/** GR-reset's "Save new password": uses the link once, ends every session,
 *  clears any lock and signs this browser in (GR-reset-done: "You're signed in"). */
export async function resetShopperPassword(slug: string, rawToken: unknown, next: string, again: string, headers: Headers, now = new Date()): Promise<ResetResult> {
  const errors = resetErrors(next, again);
  if (Object.keys(errors).length) return { ok: false, errors };
  if (!allowed(`shopper-reset:${clientIp(headers)}`, SHOPPER_LIMITS.resetPerIp)) return { ok: false, errors: { next: SHOPPER_ERRORS.tooMany } };
  const store = await accountStore(slug);
  if (store && !allowed(`shopper-reset-store:${store.id}`, SHOPPER_LIMITS.resetPerStore)) return { ok: false, errors: { next: SHOPPER_ERRORS.tooMany } };
  const found = store ? await resetTokenShopper(store.id, rawToken, now) : null;
  if (!store || !found) return { ok: false, expired: true };
  // Used once: only the update that marks it used goes on.
  const used = await prisma.shopperResetToken.updateMany({ where: { id: found.tokenId, usedAt: null }, data: { usedAt: now } });
  if (used.count !== 1) return { ok: false, expired: true };
  const shopper = await prisma.shopper.findUniqueOrThrow({ where: { id: found.shopperId }, select: VIEW });
  // The reset link reached the mailbox, so it confirms the email too.
  await prisma.shopper.updateMany({ where: { id: shopper.id, confirmedAt: null }, data: { confirmedAt: now } });
  await setShopperPassword(shopper, next, store.slug);
  await prisma.shopperResetToken.deleteMany({ where: { shopperId: shopper.id, id: { not: found.tokenId } } });
  return { ok: true };
}

/**
 * Saves a new password (GR-reset, and GR-password for the next helper): ends
 * every session of this shopper, clears any sign-in lock, and signs this
 * browser in again with a new token. The caller checks the password's rules.
 */
/** After a change of sign-in email (GR-details): every session of this
 *  shopper ends, open reset and confirm links die, and this browser gets a
 *  fresh session. */
export async function endOtherShopperSessions(shopper: { id: string; storeId: string }, slug: string): Promise<void> {
  await prisma.$transaction([
    prisma.shopperSession.deleteMany({ where: { shopperId: shopper.id } }),
    prisma.shopperResetToken.deleteMany({ where: { shopperId: shopper.id } }),
    prisma.shopperConfirmToken.deleteMany({ where: { shopperId: shopper.id } }),
  ]);
  await setCookie(slug, await startShopperSession(shopper));
}

export async function setShopperPassword(shopper: { id: string; storeId: string; email: string }, plain: string, slug: string): Promise<void> {
  const passwordHash = await hashPassword(plain);
  await prisma.$transaction([prisma.shopper.update({ where: { id: shopper.id }, data: { passwordHash } }), prisma.shopperSession.deleteMany({ where: { shopperId: shopper.id } })]);
  await clearFailures(shopperLoginKey(shopper.storeId, shopper.email));
  await setCookie(slug, await startShopperSession(shopper));
}
