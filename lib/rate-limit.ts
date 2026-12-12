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
export const LIMITS = {
  login: { limit: 10, windowMs: 15 * 60_000 },
  loginEmail: { limit: 20, windowMs: 15 * 60_000 },
  register: { limit: 5, windowMs: 60 * 60_000 },
  checkout: { limit: 20, windowMs: 10 * 60_000 },
  signup: { limit: 10, windowMs: 10 * 60_000 },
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

/** Number of live windows held (for tests and monitoring). */
export function bucketCount(): number {
  return buckets.size;
}

/**
 * The caller's IP. Traefik sits in front of the app and replaces any
 * X-Forwarded-For the client sent, so the first entry is the real client.
 */
export function clientIp(headers: Headers): string {
  const first = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (first) return first;
  return headers.get("x-real-ip")?.trim() || "unknown";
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
export function rateLimited(req: NextRequest, name: string, limit: Limit, extraKey?: string) {
  if (!rateLimitEnabled()) return null;
  const key = `${name}:${extraKey ?? clientIp(req.headers)}`;
  const r = hit(key, limit);
  if (r.ok) return null;
  const res = fail("RATE_LIMITED", "Too many requests. Please wait a moment and try again.", 429);
  res.headers.set("Retry-After", String(r.retryAfter));
  return res;
}

/** Test helper: forget every window. */
export function resetRateLimits(): void {
  buckets.clear();
}
