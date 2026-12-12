// Kgosi — Login endpoint (spec 0009).
// POST /api/auth/login  { email, password }
//   → verifies credentials, starts a session (httpOnly cookie), returns the
//     public Customer shape.
//   → bad credentials (unknown email OR wrong password) → generic 401 so we
//     never reveal whether an email is registered.

import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail, readJson, BodyTooLargeError, tooLarge } from "@/lib/http";
import { LIMITS, rateLimited, failuresBlocked, recordFailure } from "@/lib/rate-limit";
import { LoginSchema } from "@/lib/schemas";
import { verifyPassword, createSessionToken, setSessionCookie } from "@/lib/auth";
import { customerSelect, serializeCustomer } from "@/lib/customer";

const INVALID = () =>
  fail("INVALID_CREDENTIALS", "Incorrect email or password", 401);
const FAILURES = "login-failures";

export async function POST(req: NextRequest) {
  const limited = rateLimited(req, "login", LIMITS.login);
  if (limited) return limited;

  let raw: unknown;
  try {
    raw = await readJson(req);
  } catch (err) {
    if (err instanceof BodyTooLargeError) return tooLarge();
    return fail("VALIDATION", "Invalid JSON body", 400);
  }

  const parsed = LoginSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("VALIDATION", "Invalid request body", 400, parsed.error.flatten());
  }

  const { email, password } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  // Also cap wrong guesses per account, so spreading them over many IPs
  // doesn't help. Only failures count, so nobody can lock a customer out by
  // repeating their correct sign-in, and the window clears itself.
  const perAccount = failuresBlocked(FAILURES, LIMITS.loginFailures, normalizedEmail);
  if (perAccount) return perAccount;
  const failed = () => {
    recordFailure(FAILURES, LIMITS.loginFailures, normalizedEmail);
    return INVALID();
  };

  // Fetch the hash separately from the public shape so passwordHash never
  // escapes this handler.
  const record = await prisma.customer.findUnique({
    where: { email: normalizedEmail },
    select: { id: true, passwordHash: true },
  });

  if (!record) {
    // Run a dummy compare to keep timing comparable regardless of whether the
    // email exists (avoids a trivial user-enumeration side channel).
    await verifyPassword(password, "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv");
    return failed();
  }

  const valid = await verifyPassword(password, record.passwordHash);
  if (!valid) return failed();

  const customer = await prisma.customer.findUnique({
    where: { id: record.id },
    select: customerSelect,
  });
  if (!customer) return INVALID();

  const token = await createSessionToken(customer.id);
  const res = ok(serializeCustomer(customer));
  setSessionCookie(res, token);
  return res;
}
