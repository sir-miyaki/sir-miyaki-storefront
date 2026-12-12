// Sir Miyaki — Account endpoint (spec 0009).
// GET /api/account (auth required) → the signed-in Customer with orders[] +
//   addresses[] (BACKEND.md §1 shape). 401 when not signed in.
// This is the POPIA §3.7 "access" surface — the customer reads exactly the
// fulfilment data we hold. passwordHash is never selected/returned.

import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/http";
import { getSessionCustomerId } from "@/lib/auth";
import { customerSelect, serializeCustomer } from "@/lib/customer";

export async function GET() {
  const customerId = await getSessionCustomerId();
  if (!customerId) {
    return fail("UNAUTHENTICATED", "You must be signed in", 401);
  }

  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    select: customerSelect,
  });

  // Valid token but the customer no longer exists → treat as unauthenticated.
  if (!customer) {
    return fail("UNAUTHENTICATED", "You must be signed in", 401);
  }

  return ok(serializeCustomer(customer));
}
