// /dashboard/<slug>/settings/collection (owner only): Collection from your
// store (step 11, second canvas OC-settings and OC-settings-saved, phone and
// computer). Checkout offers collection only while this is on.
//
// Not drawn: the way in. Like CT-list, it opens by address for now; Settings
// > Delivery keeps its own Collection panel (OS-delivery), which saves the
// same switch, address and times.
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { SMIcon } from "@/components/ui/SMIcon";
import { requireStoreAccess } from "@/lib/platform";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { collectionView } from "@/lib/dashboard/collection";
import { saveCollectionAction } from "./actions";
import { CollectionForm } from "./CollectionForm";
import styles from "./Collection.module.css";

export const metadata: Metadata = { title: "Collection · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function CollectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const showSaved = (await searchParams)?.saved === "1";
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/settings/collection`);
  const backHref = `/dashboard/${store.slug}/settings/delivery`;
  return (
    <AppFrame
      {...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, `/dashboard/${store.slug}/settings`, "Settings", { role, newAlerts: await newAlertCount(store) })}
      phoneCurrent={`/dashboard/${store.slug}/more`}
    >
      <a href={backHref} className={styles.back}>
        <SMIcon name="arrow_back" />
        Settings
      </a>
      <CollectionForm
        key={store.updatedAt.getTime()}
        saved={collectionView(store)}
        showSaved={showSaved}
        backHref={backHref}
        action={saveCollectionAction.bind(null, store.slug)}
      />
    </AppFrame>
  );
}
