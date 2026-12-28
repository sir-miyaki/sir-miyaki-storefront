// /dashboard/<slug>/products: the store's products.
import type { Metadata } from "next";
import { AppShell, ui } from "@/components/platform/AppShell";
import { formatRand, getPlan } from "@/lib/plans";
import { requireStoreAccess } from "@/lib/platform";
import { storeNav } from "@/lib/dashboard/nav";
import { listProducts } from "@/lib/dashboard/products";
import { badgeClass } from "../../_components/ui";
import { groupWords } from "@/lib/shop/wording";

export const metadata: Metadata = { title: "Products · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ProductsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ saved?: string; deleted?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { viewer, role, store } = await requireStoreAccess(slug, undefined, `/dashboard/${slug}/products`);
  const products = await listProducts(store.id);
  const plan = getPlan(store.subscription?.plan);
  const atLimit = plan.productLimit !== null && products.length >= plan.productLimit;

  return (
    <AppShell area={store.name} nav={storeNav(store.slug, role)} who={viewer.email}>
      <div className={ui.stack}>
        <div className={ui.between}>
          <h1 className={ui.h1}>Products</h1>
          {/* Temporary link (build list): Aisles / Categories (CT-list) until the new products screens (FD-saved) link it. */}
          {role === "owner" ? (
            <a href={`/dashboard/${store.slug}/products/aisles`} className={ui.btn}>
              {groupWords(store.kind).plural}
            </a>
          ) : null}
          {!atLimit ? (
            <a href={`/dashboard/${store.slug}/products/new`} className={`${ui.btn} ${ui.btnPrimary}`}>
              Add a product
            </a>
          ) : null}
        </div>
        {sp.saved ? <p className={`${ui.notice} ${ui.noticeOk}`} role="status">Product saved.</p> : null}
        {sp.deleted ? <p className={`${ui.notice} ${ui.noticeOk}`} role="status">Product deleted.</p> : null}
        <p className={ui.muted}>
          {products.length} of {plan.productLimit === null ? "unlimited" : plan.productLimit} products on the {plan.name} plan.
        </p>
        {atLimit ? (
          <p className={ui.notice}>You&apos;ve reached your plan&apos;s product limit. Remove a product to add another.</p>
        ) : null}

        {products.length === 0 ? (
          <section className={ui.card}>
            <p>No products yet. Add your first one and it shows in your store straight away.</p>
          </section>
        ) : (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">Price</th>
                  <th scope="col">Stock</th>
                  <th scope="col">Showing</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <a href={`/dashboard/${store.slug}/products/${p.id}`}>{p.name}</a>
                      {p.category ? <div className={ui.small}>{p.category}</div> : null}
                    </td>
                    <td>{formatRand(p.priceCents)}</td>
                    <td>{p.stock}</td>
                    <td>
                      <span className={badgeClass(p.active ? "ok" : "muted")}>{p.active ? "Showing" : "Hidden"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
