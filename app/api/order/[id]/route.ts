// Sir Miyaki — Order confirmation reader (spec 0008).
//   GET /api/order/:id → Order (BACKEND.md §2 shape); 404 if unknown.
// Backs the /order/:id confirmation screen. Returns the persisted Order with its
// recomputed totals + snapshotted line items. Only fulfilment data is stored —
// no card fields exist on the Order (POPIA §3.7 / PayFast boundary).

import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/http";
import { serializeOrder } from "@/lib/order";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const order = await prisma.order.findUnique({
    where: { id },
    include: { items: true },
  });

  if (!order) {
    return fail("NOT_FOUND", `Order "${id}" not found.`, 404);
  }

  return ok(serializeOrder(order));
}
