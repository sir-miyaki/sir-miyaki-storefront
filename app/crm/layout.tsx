// Every /crm page sits inside this gate. The CRM's loading outline
// (loading.tsx) makes Next stream a page, and a page that streams has already
// sent its title and the outline ("Kgosi CRM") before its own notFound() runs,
// with status 200. Checking here, outside the loading boundary, means anyone
// who isn't Kgosi staff gets the plain not-found page with status 404 and no
// trace of the CRM. Each page and action still checks for itself.
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { adminClaimOpen, getViewer } from "@/lib/platform";

export default async function CrmLayout({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  if (!viewer) notFound();
  // On the test site, while nobody holds the Kgosi admin role, /crm offers the
  // one-time claim to a signed-in person (app/crm/page.tsx).
  if (viewer.role !== "kgosi_admin" && !(await adminClaimOpen(viewer.email))) notFound();
  return children;
}
