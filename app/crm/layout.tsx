// Second line behind the front gate in middleware.ts (lib/crm/gate.ts), which
// already shows anyone who isn't Kgosi staff the site's own 404 page. If that
// gate were ever skipped, this still answers 404 before the CRM's loading
// outline (loading.tsx) could stream a page with status 200. Each page and
// action still checks for itself.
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
