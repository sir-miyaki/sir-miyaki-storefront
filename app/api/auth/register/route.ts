// Kgosi — Register endpoint (spec 0009).
// POST /api/auth/register  { name, email, password }
//   → creates a Customer (bcrypt-hashed password, never plaintext), starts a
//     session (httpOnly cookie), and returns the public Customer shape.
//   → duplicate email rejected with 409 CONFLICT.
// POPIA (§3.7): we store only fulfilment data; passwords are hashed, never
// stored in clear, and never returned.

import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ok, fail, readJson, BodyTooLargeError, tooLarge } from "@/lib/http";
import { LIMITS, rateLimited } from "@/lib/rate-limit";
import { RegisterSchema } from "@/lib/schemas";
import { hashPassword, createSessionToken, setSessionCookie } from "@/lib/auth";
import { customerSelect, serializeCustomer } from "@/lib/customer";

export async function POST(req: NextRequest) {
  const limited = rateLimited(req, "register", LIMITS.register);
  if (limited) return limited;

  let raw: unknown;
  try {
    raw = await readJson(req);
  } catch (err) {
    if (err instanceof BodyTooLargeError) return tooLarge();
    return fail("VALIDATION", "Invalid JSON body", 400);
  }

  const parsed = RegisterSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("VALIDATION", "Invalid request body", 400, parsed.error.flatten());
  }

  const { name, email, password } = parsed.data;
  const normalizedEmail = email.toLowerCase();
  const passwordHash = await hashPassword(password);

  let customer;
  try {
    customer = await prisma.customer.create({
      data: {
        name,
        email: normalizedEmail,
        passwordHash,
        memberSince: String(new Date().getFullYear()),
      },
      select: customerSelect,
    });
  } catch (err) {
    // P2002 = unique constraint on email → already registered.
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return fail("EMAIL_TAKEN", "An account with that email already exists", 409);
    }
    throw err;
  }

  const token = await createSessionToken(customer.id);
  const res = ok(serializeCustomer(customer), 201);
  setSessionCookie(res, token);
  return res;
}
