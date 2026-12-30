// /<store>/track/<reference>: where a paid order is (step 10: GR-track,
// ST-track, BT-track, BK-track, phone and computer). The store's own header
// and footer come from the store layout; this page is the body all four
// drawings share. Who may open it is lib/shop/track.ts.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { clientIp, hit, LIMITS, rateLimitEnabled } from "@/lib/rate-limit";
import { loadStore } from "@/lib/shop/store";
import { loadTrack } from "@/lib/shop/track";
import { trackView } from "@/lib/shop/track-view";
import { getShopper } from "@/lib/shop/shopper-auth";
import { accountPath, signinPath } from "@/lib/shop/shopper-paths";
import { safeEmail } from "@/lib/shop/theme";
import { TrackOrderPage } from "@/components/storefront/TrackOrder";

export const metadata: Metadata = { title: "Track your order", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function TrackPage({ params }: { params: Promise<{ store: string; ref: string }> }) {
  const { store: slug, ref } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  // References are guessed one page at a time: limit each visitor.
  if (rateLimitEnabled() && !hit(`track:${clientIp(await headers())}`, LIMITS.checkout).ok) notFound();
  const shopper = await getShopper(store.slug);
  const found = await loadTrack(store.id, ref, shopper?.id ?? null);
  if (found.kind === "signin") redirect(signinPath(store.slug, `/${store.slug}/track/${found.reference}`));
  if (found.kind !== "ok") notFound();
  const view = trackView(found.order, store);
  const contact = safeEmail(store.contactEmail);
  return <TrackOrderPage view={view} backHref={accountPath(store.slug)} contactHref={contact ? `mailto:${contact}` : null} />;
}
