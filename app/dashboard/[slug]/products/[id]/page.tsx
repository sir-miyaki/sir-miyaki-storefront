// /dashboard/<slug>/products/<id>: edit, hide/show or delete a product.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell, ui } from "@/components/platform/AppShell";
import { requireStoreAccess } from "@/lib/platform";
import { centsToInput } from "@/lib/dashboard/forms";
import { storeNav } from "@/lib/dashboard/nav";
import { getProduct, sizesToText } from "@/lib/dashboard/products";
import { deleteProductAction, saveProductAction, setProductActiveAction } from "../../../actions";
import { ProductForm } from "../../../_components/ProductForm";
import { ActionForm } from "@/components/platform/serverForm";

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
  const { viewer, role, store } = await requireStoreAccess(slug, undefined, `/dashboard/${slug}/products/${encodeURIComponent(id)}`);
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) notFound();
  const product = await getProduct(store.id, id);
  if (!product) notFound();

  const save = saveProductAction.bind(null, store.slug, product.id);
  const toggle = setProductActiveAction.bind(null, store.slug, product.id, !product.active);
  const remove = deleteProductAction.bind(null, store.slug, product.id);

  return (
    <AppShell area={store.name} nav={storeNav(store.slug, role)} who={viewer.email}>
      <div className={ui.stack}>
        <p>
          <a href={`/dashboard/${store.slug}/products`}>Back to products</a>
        </p>
        <h1 className={ui.h1}>{product.name}</h1>
        <p className={`${ui.small} ${ui.mono}`}>
          /{store.slug}/p/{product.slug}
        </p>
        {/* Temporary link (build list): CT-product until the new product screens (FD-edit) link it. */}
        {role === "owner" ? (
          <p>
            <a href={`/dashboard/${store.slug}/products/${product.id}/aisle`}>Where it shows</a>
          </p>
        ) : null}

        <section className={ui.card}>
          <ProductForm
            action={save}
            submitLabel="Save changes"
            initial={{
              name: product.name,
              description: product.description,
              category: product.category,
              price: centsToInput(product.priceCents),
              compareAt: centsToInput(product.compareAtCents),
              imageUrl: product.imageUrl ?? "",
              hoverImageUrl: product.hoverImageUrl ?? "",
              galleryUrls: product.galleryUrls.join("\n"),
              tag: product.tag,
              sizes: sizesToText(product.sizes),
              stock: String(product.stock),
              active: product.active,
            }}
          />
        </section>

        <section className={ui.card} aria-labelledby="more-h">
          <h2 id="more-h" className={ui.h2}>
            More
          </h2>
          <div className={ui.stack}>
            <ActionForm action={toggle}>
              <button type="submit" className={ui.btn}>
                {product.active ? "Hide from store" : "Show in store"}
              </button>
            </ActionForm>
            <ActionForm action={remove} className={ui.form}>
              {sp.delete === "confirm" ? (
                <p className={`${ui.notice} ${ui.noticeDanger}`} role="alert">
                  Tick the box to confirm.
                </p>
              ) : null}
              <label className={ui.check}>
                <input type="checkbox" name="confirm" required />
                <span>Yes, delete this product for good. Past orders keep their details.</span>
              </label>
              <button type="submit" className={`${ui.btn} ${ui.btnDanger}`}>
                Delete product
              </button>
            </ActionForm>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
