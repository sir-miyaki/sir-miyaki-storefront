"use server";
// "Mark all as read" on the CRM's alerts (CO-alerts). Kgosi staff only; only
// the staff member's own cookie changes, nothing in the database.
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/platform";
import { markCrmAlertsRead } from "@/lib/crm/alerts";

export async function markCrmAlertsReadAction(): Promise<void> {
  await requireAdmin("/crm/alerts");
  await markCrmAlertsRead();
  redirect("/crm/alerts");
}
