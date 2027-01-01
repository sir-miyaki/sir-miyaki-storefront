"use server";
// Staging only: the first signed-in person may become the Kgosi admin while
// nobody holds the role (only an email in KGOSI_ADMIN_EMAILS, when it is set). claimAdmin() re-checks staging and the admin count
// inside a transaction, so this can't be replayed on production.
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { adminClaimOpen, claimAdmin, getViewer } from "@/lib/platform";

export async function claimAdminAction(): Promise<void> {
  const viewer = await getViewer();
  if (!viewer) notFound();
  if (await adminClaimOpen(viewer.email)) await claimAdmin(viewer, await headers());
  redirect("/crm");
}
