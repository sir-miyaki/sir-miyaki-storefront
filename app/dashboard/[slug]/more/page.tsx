// /dashboard/<slug>/more (owner only): the phone's More tab (build plan step
// 3; designs OS-more-p and OS-more). Everything that isn't on the tabs below.
//
// Until each section's approved screen is built, its row goes to today's
// older page where there is one and is left out where there isn't (listed
// under "Temporary links" in the build plan): Customers, Stock levels,
// Discount codes, Staff and Security have no page yet; Store details, Look,
// Payments and Delivery open today's settings page.
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { PageHead } from "@/components/owner/OwnerPage";
import { requireStoreAccess } from "@/lib/platform";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { moreSections } from "@/lib/dashboard/more";
import { MoreList } from "./MoreList";

export const metadata: Metadata = { title: "More · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function MorePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = `/dashboard/${slug}/more`;
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], page);
  return (
    <AppFrame {...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, page, "More", { role, newAlerts: await newAlertCount(store) })}>
      <PageHead kick="Your store" title="More" lead="Everything that isn't on the tabs below." />
      <MoreList sections={moreSections(store.slug)} />
    </AppFrame>
  );
}
