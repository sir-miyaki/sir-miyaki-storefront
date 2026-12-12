// Kgosi — Auth helpers (spec 0009).
// Single source for password hashing + stateless session handling, reused by
// the auth/account route handlers. Sessions are signed JWTs carried in an
// httpOnly, secure (in prod), SameSite=Lax cookie — never readable from JS,
// never exposing the password hash. POPIA (§3.7): we store only fulfilment
// data and never card data; passwords are hashed (bcrypt), never plaintext.

import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import type { NextResponse } from "next/server";
import { cookies } from "next/headers";

export const SESSION_COOKIE = "sm_session";

const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days, in seconds
const BCRYPT_ROUNDS = 10;

// Dev fallback keeps the flow working without extra env wiring. Production
// fails closed: with no AUTH_SECRET (or the public dev string) anyone could
// forge a session, so signing and verifying refuse to run. The secret only
// signs tokens (it never touches passwords, which are bcrypt-hashed). Read
// lazily so `next build` never needs the secret.
export const DEV_AUTH_SECRET = "kgosi-dev-session-secret-change-me";

let warnedMissingSecret = false;

export function sessionSecret(env: NodeJS.ProcessEnv = process.env): Uint8Array {
  const secret = env.AUTH_SECRET?.trim();
  if (env.NODE_ENV === "production" && (!secret || secret === DEV_AUTH_SECRET)) {
    // Token readers swallow this (everyone looks signed out), so say it loudly once.
    if (!warnedMissingSecret) {
      warnedMissingSecret = true;
      console.error("[auth] AUTH_SECRET is missing or is the dev value; sessions are disabled");
    }
    throw new Error("AUTH_SECRET must be set to a long random value in production");
  }
  return new TextEncoder().encode(secret || DEV_AUTH_SECRET);
}

// ─────────────────────────── Passwords ───────────────────────────

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

// ─────────────────────────── Session token ───────────────────────────

export interface SessionPayload {
  /** Customer id. */
  sub: string;
}

/** Mint a signed session JWT for the given customer id. */
export async function createSessionToken(customerId: string): Promise<string> {
  return new SignJWT({ sub: customerId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(customerId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(sessionSecret());
}

/** Verify a session JWT; returns the customer id or null when invalid/expired. */
export async function readSessionToken(
  token: string | undefined
): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, sessionSecret(), {
      algorithms: ["HS256"],
    });
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

// ─────────────────────────── Cookie helpers ───────────────────────────

/** Attach the session cookie to a response (login / register). */
export function setSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set({
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}

/** Expire the session cookie on a response (logout). */
export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set({
    name: SESSION_COOKIE,
    value: "",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Resolve the authenticated customer id from the incoming request's session
 * cookie. Returns null when there is no valid session. Reads via next/headers
 * cookies() so it works in route handlers without a NextRequest reference.
 */
export async function getSessionCustomerId(): Promise<string | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  return readSessionToken(token);
}
