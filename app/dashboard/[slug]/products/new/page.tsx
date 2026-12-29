// /dashboard/<slug>/products/new: Add product (FD-form; FD-uploading while
// photos go up; FD-missing when something must be fixed). Owner and staff.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { planInForce } from "@/lib/plan-change-words";
import { AppFrame } from "@/components/platform/AppFrame";
import { PageHead } from "@/components/owner/OwnerPage";
import { SMIcon } from "@/components/ui/SMIcon";
import { requireStoreAccess } from "@/lib/platform";
import { PRODUCT_WORDS as W } from "@/lib/dashboard/product-words";
import { saveProductAction } from "../../../actions";
import { productsFrame } from "../frame";
import { EMPTY_PRODUCT, ProductForm } from "../ProductForm";
import styles from "../Products.module.css";

export const metadata: Metadata = { title: "Add product · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function NewProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireStoreAccess(slug, ["owner", "staff"], `/dashboard/${slug}/products/new`);
  const base = `/dashboard/${access.store.slug}/products`;
  // FD-limit: Add product is paused at the plan's product limit.
  const limit = planInForce(access.store.subscription).productLimit;
  if (limit !== null && (await prisma.storeProduct.count({ where: { storeId: access.store.id } })) >= limit) redirect(base);
  return (
    <AppFrame {...await productsFrame(access)}>
      <a href={base} className={styles.back}>
        <SMIcon name="arrow_back" />
        {W.back}
      </a>
      <PageHead kick={W.formKick} title={W.add} />
      <ProductForm
        slug={access.store.slug}
        action={saveProductAction.bind(null, access.store.slug, null)}
        initial={EMPTY_PRODUCT}
        submitLabel={W.save}
        cancelHref={base}
      />
    </AppFrame>
  );
}
