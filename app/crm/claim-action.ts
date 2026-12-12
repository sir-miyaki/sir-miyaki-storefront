"use server";
// Staging only: the first signed-in person may become the Kgosi admin while
// nobody holds the role. claimAdmin() re-checks staging and the admin count
// inside a transaction, so this can't be replayed on production.
import { redirect } from "next/navigation";
import { adminClaimOpen, claimAdmin, requireViewer } from "@/lib/platform";

export async function claimAdminAction(): Promise<void> {
  const viewer = await requireViewer("/crm");
  if (await adminClaimOpen()) await claimAdmin(viewer);
  redirect("/crm");
}
