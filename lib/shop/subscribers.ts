// A store's own mailing list: shoppers join from the "The list" band on the
// store's home page and leave again through a signed link. Server only.
//
// Privacy: only the email, the moment they agreed and the moment they left
// are kept. Nothing here logs an email, and joining answers the same way
// whether the email was new or already on the list, so the form can't be used
// to find out who is on it.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { hit, rateLimitEnabled, type Limit } from "@/lib/rate-limit";
import { StoreSubscribeSchema } from "@/lib/schemas";
import { authSecret, publicUrl } from "@/lib/secret";
import { loadStore } from "./store";

/** Roomy for people (many shoppers share one mobile address), tight for scripts. */
export const LIST_LIMITS = {
  /** Sign-ups from one address, across all stores. */
  perIp: { limit: 20, windowMs: 10 * 60_000 },
  /** Sign-ups from one address to one store. */
  perIpStore: { limit: 5, windowMs: 10 * 60_000 },
  /** Sign-ups to one store from everywhere, so nobody can flood a store's list. */
  perStore: { limit: 300, windowMs: 60 * 60_000 },
  /** Unsubscribe presses from one address. */
  leavePerIp: { limit: 30, windowMs: 10 * 60_000 },
} satisfies Record<string, Limit>;

export const TOO_MANY = "Too many tries from here just now. Please wait a few minutes and try again.";

/**
 * Counts one sign-up from `ip`, across all stores; false when used up. Checked
 * before the store is looked up, so a script can't make the site look up
 * stores without limit.
 */
export function joinIpAllowed(ip: string, now = Date.now()): boolean {
  if (!rateLimitEnabled()) return true;
  return hit(`store-list:${ip}`, LIST_LIMITS.perIp, now).ok;
}

/**
 * Counts one sign-up from `ip` to the store with id `storeId`; false when used
 * up. Only called for a store that exists and is open, so made-up store
 * addresses never fill the shared rate-limit table. Stops at the first limit
 * used up, so a refused try doesn't also count against the store.
 */
export function joinStoreAllowed(ip: string, storeId: string, now = Date.now()): boolean {
  if (!rateLimitEnabled()) return true;
  if (!hit(`store-list:${ip}:${storeId}`, LIST_LIMITS.perIpStore, now).ok) return false;
  return hit(`store-list-store:${storeId}`, LIST_LIMITS.perStore, now).ok;
}

/** Both sign-up limits in order, stopping at the first one used up. */
export function joinAllowed(ip: string, storeId: string, now = Date.now()): boolean {
  return joinIpAllowed(ip, now) && joinStoreAllowed(ip, storeId, now);
}

/** Counts one unsubscribe press from `ip`; false when the limit is used up. */
export function leaveAllowed(ip: string, now = Date.now()): boolean {
  if (!rateLimitEnabled()) return true;
  return hit(`store-list-leave:${ip}`, LIST_LIMITS.leavePerIp, now).ok;
}

export type JoinResult = { ok: true } | { ok: false; error: string };

export const JOIN_ERRORS = {
  email: "Enter a valid email address.",
  closed: "This store isn't taking sign-ups right now.",
} as const;

/**
 * Adds an email to a store's list. `company` is the hidden honeypot field:
 * people never see it, so anything in it means a script, which gets the same
 * answer as everyone else and is not saved.
 */
export async function joinList(
  slug: string,
  input: { email: string; company?: string },
  ip?: string,
): Promise<JoinResult> {
  const parsed = StoreSubscribeSchema.safeParse({ email: input.email });
  if (!parsed.success) return { ok: false, error: JOIN_ERRORS.email };
  const store = await loadStore(slug);
  if (!store || store.status !== "open") return { ok: false, error: JOIN_ERRORS.closed };
  if (ip !== undefined && !joinStoreAllowed(ip, store.id)) return { ok: false, error: TOO_MANY };
  if ((input.company ?? "").trim() !== "") return { ok: true };
  try {
    await prisma.storeSubscriber.create({
      data: { storeId: store.id, email: parsed.data.email, consentAt: new Date() },
    });
  } catch (err) {
    // Already on this store's list, or left it: answer exactly as for a new
    // email, and change nothing. Anyone can type any address here, so the form
    // must never undo someone's own unsubscribe; coming back will need the
    // confirm link that arrives with the store's emails.
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
  }
  return { ok: true };
}

// ------------------------------------------------------------ unsubscribe --

function tokenKey(): Buffer {
  return createHash("sha256").update(`kgosi:store-unsubscribe:v1:${authSecret()}`).digest();
}

function sign(storeId: string, subscriberId: string): string {
  return createHmac("sha256", tokenKey()).update(`${storeId}:${subscriberId}`).digest("base64url");
}

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** The token in a subscriber's unsubscribe link. It names no email. */
export function unsubscribeToken(storeId: string, subscriberId: string): string {
  return `${subscriberId}.${sign(storeId, subscriberId)}`;
}

/** The subscriber id a token was made for, or null when it wasn't made by us for this store. */
export function readUnsubscribeToken(storeId: string, token: unknown): string | null {
  if (typeof token !== "string" || token.length > 200) return null;
  const dot = token.indexOf(".");
  if (dot < 1) return null;
  const id = token.slice(0, dot);
  if (!ID_RE.test(id)) return null;
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(sign(storeId, id));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return id;
}

/** Full unsubscribe address for a subscriber, for the emails that come later. */
export function unsubscribeUrl(slug: string, storeId: string, subscriberId: string): string {
  return `${publicUrl()}/${slug}/unsubscribe?t=${encodeURIComponent(unsubscribeToken(storeId, subscriberId))}`;
}

export type LeaveResult = { ok: true } | { ok: false; error: string };

export const LEAVE_ERROR = "This unsubscribe link doesn't work. Ask the store to take you off its list.";

/**
 * Takes a subscriber off the store's list (marks when they left, so the owner
 * never mails them again). Pressing it twice is fine: a
 * signed link for someone already gone still answers "done".
 */
export async function leaveList(slug: string, token: unknown): Promise<LeaveResult> {
  const store = await loadStore(slug);
  if (!store) return { ok: false, error: LEAVE_ERROR };
  const id = readUnsubscribeToken(store.id, token);
  if (!id) return { ok: false, error: LEAVE_ERROR };
  await prisma.storeSubscriber.updateMany({
    where: { id, storeId: store.id, unsubscribedAt: null },
    data: { unsubscribedAt: new Date() },
  });
  return { ok: true };
}

/**
 * GR-signup's "Send me news and offers" box and GR-emails' News and offers
 * switch: joins the store's list with the same consent as the list form (the
 * moment they agreed), and like it never undoes someone's own unsubscribe.
 * The caller has already checked the store and the email.
 */
export async function joinListFromAccount(storeId: string, email: string, now = new Date()): Promise<void> {
  try {
    await prisma.storeSubscriber.create({ data: { storeId, email: email.trim().toLowerCase(), consentAt: now } });
  } catch (err) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
  }
}

/** GR-emails' News and offers switched off: the same as the unsubscribe link. */
export async function leaveListFromAccount(storeId: string, email: string, now = new Date()): Promise<void> {
  await prisma.storeSubscriber.updateMany({ where: { storeId, email: email.trim().toLowerCase(), unsubscribedAt: null }, data: { unsubscribedAt: now } });
}
