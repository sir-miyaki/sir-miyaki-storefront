// CSV download of the CRM store list, with the same filters as the page.
// Kgosi admins only: anyone else gets the same plain 404 as the CRM pages.
import type { NextRequest } from "next/server";
import { getViewer } from "@/lib/platform";
import { listStoresForExport, parseListParams } from "@/lib/crm/list";
import { csvFileName, storesCsv } from "@/lib/crm/export";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/crm/audit";
import { staffActor } from "@/lib/crm/staff";
import { parseStoreIds } from "@/lib/crm/tags";
import { SEND_LIMIT } from "@/lib/crm/client-actions";
import { hit, rateLimitEnabled } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<Response> {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "kgosi_admin") {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  if (rateLimitEnabled() && !hit(`crm-export:${viewer.id}`, SEND_LIMIT).ok) {
    return new Response("Too many tries. Wait a minute, then try again.", { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } });
  }
  // The first value of a repeated parameter wins, as on the page.
  const raw: Record<string, string> = Object.create(null);
  req.nextUrl.searchParams.forEach((value, key) => {
    if (!(key in raw)) raw[key] = value;
  });
  // Stores' bulk Export sends the selected rows as repeated id values.
  const picked = req.nextUrl.searchParams.getAll("id");
  const ids = picked.length > 0 ? parseStoreIds(picked) : undefined;
  if (ids === null) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const now = new Date();
  const rows = await listStoresForExport(parseListParams(raw), now, ids);
  // An export is a sensitive read: it is logged before anything is sent.
  await prisma.$transaction((tx) =>
    recordAudit(tx, { actor: staffActor(viewer), action: "export.downloaded", item: ids ? "Selected stores" : "Stores", after: `${rows.length} ${rows.length === 1 ? "store" : "stores"}`, headers: req.headers }),
  );
  return new Response(storesCsv(rows, now), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${csvFileName(now)}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
