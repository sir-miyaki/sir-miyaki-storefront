// Billing's Export CSV: the plan payments of the last 12 months. Kgosi admins
// only: anyone else gets the same plain 404 as the CRM pages. The download is
// logged in the audit log before the file is sent.
import type { NextRequest } from "next/server";
import { getViewer } from "@/lib/platform";
import { planPaymentsForExport } from "@/lib/crm/billing-page";
import { paymentsCsvFileName, planPaymentsCsv } from "@/lib/crm/export";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/crm/audit";
import { staffActor } from "@/lib/crm/staff";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<Response> {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "kgosi_admin") {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const now = new Date();
  const rows = await planPaymentsForExport(now);
  await prisma.$transaction((tx) =>
    recordAudit(tx, { actor: staffActor(viewer), action: "export.downloaded", item: "Plan payments", after: `${rows.length} ${rows.length === 1 ? "payment" : "payments"}`, headers: req.headers }),
  );
  return new Response(planPaymentsCsv(rows), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${paymentsCsvFileName(now)}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
