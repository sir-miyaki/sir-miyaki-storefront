import { notFound } from "next/navigation";
import { activeProducts, loadStore } from "@/lib/shop/store";
import { ProductCard } from "@/components/storefront/ProductCard";
import styles from "@/components/storefront/storefront.module.css";

export default async function StoreHome({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const products = await activeProducts(store.id);
  return (
    <>
      <section className={styles.section}>
        <h1 className={styles.h1}>{store.name}</h1>
        {store.tagline ? <p className={styles.lead}>{store.tagline}</p> : null}
        {store.about ? <p className={styles.about}>{store.about}</p> : null}
      </section>
      <section aria-labelledby="products-heading">
        <h2 id="products-heading" className={styles.h2}>
          Shop
        </h2>
        {products.length === 0 ? (
          <p className={styles.muted}>New products are on the way. Please check back soon.</p>
        ) : (
          <ul className={styles.grid}>
            {products.map((p) => (
              <ProductCard key={p.id} slug={store.slug} product={p} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
