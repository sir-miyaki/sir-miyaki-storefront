// Kgosi — simple per-client rate limiting for the write endpoints.
// Slows password guessing on sign-in, mass sign-ups, and bots hammering
// checkout or the sign-up forms. The store runs as one Node process (one
// container), so an in-memory fixed window is enough; move it to Postgres or
// Redis if the app ever runs as more than one instance.

import type { NextRequest } from "next/server";
import { fail } from "./http";

export interface Limit {
  /** Requests allowed per window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

/** Limits per endpoint family. Generous for people, tight for scripts. */
// Per-IP limits stay roomy because mobile carriers put many shoppers behind
// one public address, and a numbered drop brings a rush.
export const LIMITS = {
  login: { limit: 30, windowMs: 15 * 60_000 },
  /** Failed sign-ins per account (successful ones don't count). */
  loginFailures: { limit: 10, windowMs: 15 * 60_000 },
  register: { limit: 20, windowMs: 60 * 60_000 },
  checkout: { limit: 60, windowMs: 10 * 60_000 },
  signup: { limit: 20, windowMs: 10 * 60_000 },
  /** Cart changes (add, change quantity, remove): generous, as shoppers click a lot. */
  cart: { limit: 300, windowMs: 10 * 60_000 },
  /** Payment notices from senders that aren't PayFast (PayFast itself is never limited). */
  itn: { limit: 30, windowMs: 10 * 60_000 },
  /** Paystack notices from senders that aren't Paystack's published addresses. */
  paystackWebhook: { limit: 30, windowMs: 10 * 60_000 },
  /** Checks with Paystack when a shopper comes back to an order page, per order. */
  paystackReturn: { limit: 20, windowMs: 10 * 60_000 },
  /** Pay-page loads that may start a trip to Paystack, per order. */
  paystackStart: { limit: 20, windowMs: 10 * 60_000 },
  /** "Send reset link" (KW-forgot), per IP. */
  resetRequest: { limit: 10, windowMs: 15 * 60_000 },
  /** Reset emails per address: more asks still read as sent, but send nothing. */
  resetPerEmail: { limit: 3, windowMs: 15 * 60_000 },
  /** "Save new password" (KW-reset), per IP. */
  resetPassword: { limit: 10, windowMs: 15 * 60_000 },
  /** Settings, Security: password checks, two-step codes and sign-outs, per person. */
  security: { limit: 5, windowMs: 60_000 },
  // An owner's Paystack key checks (Settings, Payments), per person, so the
  // check can't be used to try keys from elsewhere.
  paystackLink: { limit: 10, windowMs: 15 * 60_000 },
  /** Logos chosen on Settings, Look, per store (each is up to 1 MB). */
  logoUpload: { limit: 20, windowMs: 10 * 60_000 },
  /** Product photos uploaded on Add product and Edit product, per store (each is up to 5 MB). */
  photoUpload: { limit: 60, windowMs: 10 * 60_000 },
  // An owner's PayFast checks (Settings, Payments), per person, for the same reason.
  payfastLink: { limit: 10, windowMs: 15 * 60_000 },
  /** The cancel steps on Billing (FH-reason's Continue, FH-confirm's Cancel my plan), per person. */
  planCancel: { limit: 10, windowMs: 10 * 60_000 },
  /** Refund requests on Billing (FH-refund's Send request), per person. */
  refundRequest: { limit: 5, windowMs: 10 * 60_000 },
  /** Order cancels (OR-cancel), per person and per store: each one emails a shopper. */
  orderCancel: { limit: 10, windowMs: 10 * 60_000 },
  /** Return requests (GR-return-new), per shopper: each one emails the store's owners. */
  returnAsk: { limit: 5, windowMs: 10 * 60_000 },
  /** The owner's return steps (approve, decline, refund), per person and per store: each emails a shopper. */
  returnStep: { limit: 20, windowMs: 10 * 60_000 },
  /** Plan changes (Settings, Plan), per person and per store: each one asks
   *  PayFast to change the subscription. */
  planChange: { limit: 5, windowMs: 10 * 60_000 },
  /** Replies sent from the Kgosi CRM's Support page, per staff member: each one emails an owner. */
  crmReply: { limit: 20, windowMs: 10 * 60_000 },
} satisfies Record<string, Limit>;

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
export const MAX_BUCKETS = 10_000;

export interface HitResult {
  ok: boolean;
  remaining: number;
  /** Seconds until the window resets. */
  retryAfter: number;
}

/** Count one request against `key`. */
export function hit(key: string, { limit, windowMs }: Limit, now = Date.now()): HitResult {
  if (buckets.size >= MAX_BUCKETS && !buckets.has(key)) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    // Still full of live windows: drop the oldest entry so memory stays bounded.
    if (buckets.size >= MAX_BUCKETS) {
      const oldest = buckets.keys().next().value;
      if (oldest !== undefined) buckets.delete(oldest);
    }
  }
  let b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + windowMs };
    buckets.set(key, b);
  }
  b.count += 1;
  return {
    ok: b.count <= limit,
    remaining: Math.max(0, limit - b.count),
    retryAfter: Math.max(1, Math.ceil((b.resetAt - now) / 1000)),
  };
}

/** Would one more request on `key` be refused? Does not count anything. */
export function isBlocked(key: string, { limit }: Limit, now = Date.now()): HitResult {
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) return { ok: true, remaining: limit, retryAfter: 0 };
  return {
    ok: b.count < limit,
    remaining: Math.max(0, limit - b.count),
    retryAfter: Math.max(1, Math.ceil((b.resetAt - now) / 1000)),
  };
}

/** Number of live windows held (for tests and monitoring). */
export function bucketCount(): number {
  return buckets.size;
}

/**
 * The caller's IP, as seen by Traefik (the only thing in front of the app).
 * Traefik sets X-Real-Ip to the address that connected to it, and appends that
 * same address as the LAST X-Forwarded-For entry. Earlier entries can be typed
 * by the client, so they are never trusted. If a CDN is ever put in front,
 * this must change to read the CDN's client-IP header instead.
 */
export function clientIp(headers: Headers): string {
  const real = headers.get("x-real-ip")?.trim();
  if (real) return real;
  const last = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return last || "unknown";
}

/** Off in unit tests (many suites sign in repeatedly) unless RATE_LIMIT=on. */
export function rateLimitEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.RATE_LIMIT === "off") return false;
  if (env.NODE_ENV === "test") return env.RATE_LIMIT === "on";
  return true;
}

/**
 * Returns a 429 response when `req` is over the limit for `name`, else null.
 * `extraKey` keys the window on something other than the IP (e.g. the email
 * being signed in to).
 */
export function rateLimited(req: Pick<NextRequest, "headers">, name: string, limit: Limit, extraKey?: string) {
  if (!rateLimitEnabled()) return null;
  const key = `${name}:${extraKey ?? clientIp(req.headers)}`;
  const r = hit(key, limit);
  if (r.ok) return null;
  const res = fail("RATE_LIMITED", "Too many requests. Please wait a moment and try again.", 429);
  res.headers.set("Retry-After", String(r.retryAfter));
  return res;
}

/**
 * For limits that count only failures (sign-in per account): returns a 429 if
 * `key` already has too many failures, without counting this request.
 * Call `recordFailure` after a failed attempt.
 */
export function failuresBlocked(name: string, limit: Limit, key: string) {
  if (!rateLimitEnabled()) return null;
  const r = isBlocked(`${name}:${key}`, limit);
  if (r.ok) return null;
  const res = fail("RATE_LIMITED", "Too many attempts. Please wait a moment and try again.", 429);
  res.headers.set("Retry-After", String(r.retryAfter));
  return res;
}

export function recordFailure(name: string, limit: Limit, key: string): void {
  if (rateLimitEnabled()) hit(`${name}:${key}`, limit);
}

/** Test helper: forget every window. */
export function resetRateLimits(): void {
  buckets.clear();
}
