// /dashboard/<slug>/products/<id>/aisle: choosing a product's aisle and
// sub-aisle (CT-product, phone and computer); "category" in every store
// that isn't Grocery.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SMIcon } from "@/components/ui/SMIcon";
import { aisleWords } from "@/lib/dashboard/aisle-words";
import { listGroups, productPlace, SOLD_BY } from "@/lib/dashboard/aisles";
import { OWNER_LOW_STOCK_AT } from "@/lib/dashboard/stock";
import { saveProductPlaceAction } from "../../aisles/actions";
import { aislePage, Back, Frame, Head, styles } from "../../aisles/ui";
import { ProductPlaceForm } from "./ProductPlaceForm";

export const metadata: Metadata = { title: "Edit product · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ProductAislePage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { store, frame } = await aislePage(slug, `/dashboard/${slug}/products/${id}/aisle`);
  const product = await productPlace(store, id);
  if (!product) notFound();
  const w = aisleWords(store.kind);
  const groups = await listGroups(store);
  const base = `/dashboard/${store.slug}/products`;
  return (
    <Frame frame={frame}>
      <Back href={base}>Products</Back>
      <Head
        kick="Products · Edit product"
        title={product.name}
        tag={
          product.stock <= 0 ? (
            <span className={styles.tag}>
              <SMIcon name="block" size={14} />
              Sold out
            </span>
          ) : product.stock <= OWNER_LOW_STOCK_AT ? (
            <span className={`${styles.tag} ${styles.tagLow}`}>
              <SMIcon name="warning" size={14} />
              {product.stock} left
            </span>
          ) : (
            <span className={`${styles.tag} ${styles.tagSolid}`}>
              <SMIcon name="check" size={14} />
              In stock
            </span>
          )
        }
      />
      <ProductPlaceForm
        groupLabel={w.single}
        subLabel={w.sub}
        noneLabel={w.none}
        soldBy={product.soldBy}
        soldByChoices={SOLD_BY.map((o) => ({ value: o.value, label: o.label }))}
        groups={groups.map((g) => ({ id: g.id, name: g.name, subs: g.subs }))}
        categoryId={product.categoryId ?? ""}
        subCategoryId={product.subCategoryId ?? ""}
        featured={product.featured}
        cancelHref={base}
        action={saveProductPlaceAction.bind(null, store.slug, product.id)}
      />
    </Frame>
  );
}
