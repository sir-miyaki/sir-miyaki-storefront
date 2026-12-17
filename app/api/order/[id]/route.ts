// Kgosi — Order confirmation reader (spec 0008).
//   GET /api/order/:id → Order (BACKEND.md §2 shape); 404 if unknown.
// Backs the /order/:id confirmation screen. Only the browser that placed the
// order or its signed-in owner may read it (lib/order-access); anyone else gets
// the same 404 as an unknown id, so ids can't be probed. Returns the persisted Order with its
// recomputed totals + snapshotted line items. Only fulfilment data is stored —
// no card fields exist on the Order (POPIA §3.7 / PayFast boundary).

import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/http";
import { serializeOrder } from "@/lib/order";
import { getSessionCustomerId } from "@/lib/auth";
import { ORDER_ACCESS_COOKIE, canReadOrder } from "@/lib/order-access";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const order = await prisma.order.findUnique({
    where: { id },
    include: { items: true },
  });

  const notFound = () => fail("NOT_FOUND", "Order not found.", 404);
  if (!order) return notFound();

  const allowed = await canReadOrder(
    order,
    req.cookies.get(ORDER_ACCESS_COOKIE)?.value,
    await getSessionCustomerId(),
  );
  if (!allowed) return notFound();

  return ok(serializeOrder(order));
}
