// /dashboard/<slug>/share (owner only): Share your store (build plan step 3;
// designs OS-share and OS-share-done, phone and computer). The store link with
// Copy link, WhatsApp, Facebook and Instagram, one product at a time, and a QR
// code to print. Kgosi never posts for the owner.
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { PageHead } from "@/components/owner/OwnerPage";
import { requireStoreAccess } from "@/lib/platform";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { facebookShare, shareLinks, shareProducts, shownAddress, storeUrl } from "@/lib/dashboard/share";
import { qrModules, qrPath } from "@/lib/dashboard/qr";
import { productHref } from "@/lib/shop/view";
import { publicUrl } from "@/lib/secret";
import { markSharedAction } from "../../actions";
import { ShareTools } from "./ShareTools";
import styles from "./Share.module.css";

export const metadata: Metadata = { title: "Share store · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function SharePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = `/dashboard/${slug}/share`;
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], page);
  const links = shareLinks(store.name, store.slug);
  const url = storeUrl(store.slug);
  const products = (await shareProducts(store.id)).map((p) => ({
    id: p.id,
    name: p.name,
    url: `${publicUrl()}${productHref(store.slug, p.slug)}`,
    imageUrl: p.imageUrl,
  }));
  const modules = qrModules(url);
  const qr = (
    <div role="img" aria-label="QR code for your store" className={styles.qr}>
      <svg viewBox={`0 0 ${modules.length} ${modules.length}`} shapeRendering="crispEdges" aria-hidden="true">
        <path fill="#1E2A24" d={qrPath(modules)} />
      </svg>
    </div>
  );

  return (
    <AppFrame
      // OS-share marks no side menu item as current; on a phone, More (OS-share-p).
      {...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, "", "Share store", { role, newAlerts: await newAlertCount(store) })}
      phoneCurrent={`/dashboard/${store.slug}/more`}
    >
      <PageHead
        kick="Your store"
        title="Share your store"
        lead="Send your store or one product to your customers in one tap. Kgosi doesn't post for you."
      />
      <ShareTools
        url={url}
        shown={shownAddress(url)}
        whatsapp={links.whatsapp}
        facebook={facebookShare(url)}
        products={products}
        qr={qr}
        qrHref={`${page}/qr`}
        storyHref={`${page}/story`}
        onShare={markSharedAction.bind(null, store.slug)}
      />
    </AppFrame>
  );
}
