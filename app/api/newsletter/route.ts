// Kgosi — Newsletter sign-up endpoint (spec 0010).
// POST /api/newsletter  { email } → { ok: true }
// Backs the footer "Join" capture. POPIA (§3.7): opt-in, store only the email.
// The Newsletter.email column is @unique, so a repeat sign-up is idempotent —
// we swallow the unique-constraint conflict and still return { ok: true } rather
// than surfacing a 409/500 to the storefront footer.

import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ok, fail, readJson, BodyTooLargeError, tooLarge } from "@/lib/http";
import { LIMITS, rateLimited } from "@/lib/rate-limit";
import { NewsletterSchema } from "@/lib/schemas";

export async function POST(req: NextRequest) {
  const limited = rateLimited(req, "newsletter", LIMITS.signup);
  if (limited) return limited;

  let raw: unknown;
  try {
    raw = await readJson(req);
  } catch (err) {
    if (err instanceof BodyTooLargeError) return tooLarge();
    return fail("VALIDATION", "Invalid JSON body", 400);
  }

  const parsed = NewsletterSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("VALIDATION", "Invalid request body", 400, parsed.error.flatten());
  }

  const { email } = parsed.data;

  try {
    await prisma.newsletter.create({ data: { email } });
  } catch (err) {
    // P2002 = unique constraint violation: the email is already subscribed.
    // Idempotent: treat as success rather than an error.
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return ok({ ok: true });
    }
    throw err;
  }

  return ok({ ok: true });
}
