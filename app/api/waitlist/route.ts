// Kgosi — Waitlist ("Notify me") endpoint (spec 0010).
// POST /api/waitlist  { email, dropId?, productId? } → { ok: true }
// Captures a drop/product waitlist entry from the drop-aware AddToCart `notify`
// phase and the drops page. POPIA (§3.7): we store only the email + the drop or
// product reference — nothing more. De-dupe on email + ref so re-submitting the
// same "Notify me" never creates a second row (idempotent { ok: true }).

import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail, readJson, BodyTooLargeError, tooLarge } from "@/lib/http";
import { LIMITS, rateLimited } from "@/lib/rate-limit";
import { WaitlistSchema } from "@/lib/schemas";

export async function POST(req: NextRequest) {
  const limited = rateLimited(req, "waitlist", LIMITS.signup);
  if (limited) return limited;

  let raw: unknown;
  try {
    raw = await readJson(req);
  } catch (err) {
    if (err instanceof BodyTooLargeError) return tooLarge();
    return fail("VALIDATION", "Invalid JSON body", 400);
  }

  const parsed = WaitlistSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("VALIDATION", "Invalid request body", 400, parsed.error.flatten());
  }

  const { email, dropId, productId } = parsed.data;

  // De-dupe on email + the supplied reference. WaitlistEntry has no unique
  // constraint (an email can sit on several drops/products), so we check the
  // exact (email, dropId, productId) tuple before inserting.
  const existing = await prisma.waitlistEntry.findFirst({
    where: {
      email,
      dropId: dropId ?? null,
      productId: productId ?? null,
    },
    select: { id: true },
  });

  if (!existing) {
    await prisma.waitlistEntry.create({
      data: {
        email,
        dropId: dropId ?? null,
        productId: productId ?? null,
      },
    });
  }

  return ok({ ok: true });
}
