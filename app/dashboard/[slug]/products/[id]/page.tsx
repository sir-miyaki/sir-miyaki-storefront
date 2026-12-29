// /dashboard/<slug>/products/<id>: Edit product (FD-edit; "Was R380." under
// a changed price), and FD-delete's dialog at ?delete=1. Owner and staff.
// The product is looked up within this store only.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppFrame } from "@/components/platform/AppFrame";
import { PageHead, ownerStyles } from "@/components/owner/OwnerPage";
import { ActionForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import { requireStoreAccess } from "@/lib/platform";
import { getProduct } from "@/lib/dashboard/products";
import { deleteTitle, hiddenLine, priceInput, PRODUCT_WORDS as W, showingLine } from "@/lib/dashboard/product-words";
import { deleteProductAction, saveProductAction, setProductActiveAction } from "../../../actions";
import { productsFrame } from "../frame";
import { ProductForm } from "../ProductForm";
import styles from "../Products.module.css";

export const metadata: Metadata = { title: "Edit product · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function EditProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<{ delete?: string }>;
}) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const access = await requireStoreAccess(slug, ["owner", "staff"], `/dashboard/${slug}/products/${encodeURIComponent(id)}`);
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) notFound();
  const product = await getProduct(access.store.id, id);
  if (!product) notFound();
  const base = `/dashboard/${access.store.slug}/products`;
  const here = `${base}/${product.id}`;
  const photos = [product.imageUrl, ...product.galleryUrls].filter((u): u is string => Boolean(u));

  return (
    <AppFrame {...await productsFrame(access)}>
      <a href={base} className={styles.back}>
        <SMIcon name="arrow_back" />
        {W.back}
      </a>
      <PageHead kick={W.formKick} title={product.name} lead={product.active ? showingLine(product.stock) : hiddenLine(product.stock)}
        actions={
          // FD-edit-where (approved 29 Dec): a quiet button into CT-product, owners only.
          access.role === "owner" ? (
            <a className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`} href={`${base}/${product.id}/aisle`}>
              <SMIcon name="category" />
              {W.whereItShows}
            </a>
          ) : undefined
        }
      />
      <ProductForm
        slug={access.store.slug}
        action={saveProductAction.bind(null, access.store.slug, product.id)}
        initial={{
          name: product.name,
          description: product.description,
          price: priceInput(product.priceCents),
          stock: String(product.stock),
          sizes: product.sizes.map((z) => `${z.label}: ${z.stock}`).join("\n"),
          active: product.active,
          photos,
        }}
        savedPriceText={priceInput(product.priceCents)}
        submitLabel={W.saveChanges}
        cancelHref={base}
        deleteHref={`${here}?delete=1`}
      />
      {sp.delete === "1" ? (
        <div className={styles.scrim}>
          <div role="dialog" aria-modal="true" aria-labelledby="delete-h" className={styles.dialog}>
            <div className={styles.dialogHead}>
              <h2 id="delete-h" className={styles.h2}>
                {deleteTitle(product.name)}
              </h2>
              <a href={here} aria-label={W.close} className={styles.close}>
                <SMIcon name="close" />
              </a>
            </div>
            <p className={styles.dialogLine}>{W.deleteLine}</p>
            <div className={styles.row}>
              <ActionForm action={deleteProductAction.bind(null, access.store.slug, product.id)} className={styles.inline}>
                <input type="hidden" name="confirm" value="on" />
                <button type="submit" className={`${ownerStyles.btn} ${styles.btnDanger}`}>
                  {W.delete}
                </button>
              </ActionForm>
              <ActionForm action={setProductActiveAction.bind(null, access.store.slug, product.id, false)} className={styles.inline}>
                <button type="submit" className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`}>
                  {W.hideInstead}
                </button>
              </ActionForm>
              <a href={here} className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`}>
                {W.cancel}
              </a>
            </div>
          </div>
        </div>
      ) : null}
    </AppFrame>
  );
}
