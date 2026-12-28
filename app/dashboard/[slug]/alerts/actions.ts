"use server";
// "Mark all as read" on the owner's alerts (TH-overview-alerts). Checks the
// owner first; only the cookie for this store changes.
import { redirect } from "next/navigation";
import { requireStoreAccess } from "@/lib/platform";
import { markAllRead } from "@/lib/dashboard/alerts-seen";

export async function markAllReadAction(slugArg: string): Promise<void> {
  const slug = typeof slugArg === "string" && /^[a-z0-9-]{1,40}$/.test(slugArg) ? slugArg : "-";
  await requireStoreAccess(slug, ["owner"]);
  await markAllRead(slug);
  redirect(`/dashboard/${slug}/alerts`);
}
