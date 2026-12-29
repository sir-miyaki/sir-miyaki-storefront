// /dashboard/<slug>/products: the store's products (FD-empty with none yet,
// FD-saved with the table, FD-saved-hidden, FD-limit at the plan's product limit; FD-saved's note after Save product and FD-edited's
// after a new price). Owner and staff, as before.
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { PageHead, ownerStyles } from "@/components/owner/OwnerPage";
import { SMIcon } from "@/components/ui/SMIcon";
import { requireStoreAccess } from "@/lib/platform";
import { planInForce } from "@/lib/plan-change-words";
import { listProducts } from "@/lib/dashboard/products";
import { formatRand, PLANS } from "@/lib/plans";
import { aisleWords } from "@/lib/dashboard/aisle-words";
import { limitLine, limitLineLast, limitTitle, PRODUCT_WORDS as W, productCount, savedHidden, savedShowing } from "@/lib/dashboard/product-words";
import { Toast } from "../settings/plan/Toast";
import { productsFrame } from "./frame";
import styles from "./Products.module.css";

export const metadata: Metadata = { title: "Products · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ProductsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ saved?: string; changed?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const access = await requireStoreAccess(slug, ["owner", "staff"], `/dashboard/${slug}/products`);
  const { store } = access;
  const products = await listProducts(store.id);
  const base = `/dashboard/${store.slug}/products`;
  const saved = typeof sp.saved === "string" ? products.find((p) => p.id === sp.saved) : undefined;
  // FD-limit: at the plan's product limit, Add product is paused.
  const plan = planInForce(store.subscription);
  const atLimit = plan.productLimit !== null && products.length >= plan.productLimit;
  const next = atLimit ? PLANS.find((p) => p.open && p.productLimit !== null && p.productLimit > (plan.productLimit as number)) : undefined;
  const addButton = atLimit ? (
    <a className={`${ownerStyles.btn} ${ownerStyles.btnMain} ${styles.paused}`} aria-disabled="true">
      <SMIcon name="add" />
      {W.add}
    </a>
  ) : (
    <a className={`${ownerStyles.btn} ${ownerStyles.btnMain}`} href={`${base}/new`}>
      <SMIcon name="add" />
      {W.add}
    </a>
  );

  // FD-saved-categories (approved 29 Dec): a quiet Categories (Aisles in
  // Grocery) button into CT-list, for owners only, as the Aisles pages are.
  const actions = (
    <>
      {addButton}
      {access.role === "owner" ? (
        <a className={`${ownerStyles.btn} ${ownerStyles.btnQuiet}`} href={`${base}/aisles`}>
          <SMIcon name="view_list" />
          {aisleWords(store.kind).plural}
        </a>
      ) : null}
    </>
  );

  return (
    <AppFrame {...await productsFrame(access)}>
      {products.length === 0 ? (
        <>
          <PageHead kick={W.kick} title={W.title} />
          <section className={styles.empty} aria-labelledby="empty-h">
            <SMIcon name="inventory_2" size={48} style={{ color: "#A8874A" }} />
            <h2 id="empty-h" className={styles.h2}>
              {W.emptyTitle}
            </h2>
            <p className={styles.emptyLine}>{W.emptyLine}</p>
            <div className={styles.row}>{addButton}</div>
          </section>
        </>
      ) : (
        <>
          <PageHead kick={W.kick} title={W.title} lead={productCount(products.length)} actions={actions} />
          {atLimit && next ? (
            <div role="status" className={styles.note}>
              <SMIcon name="warning" />
              <div className={styles.noteText}>
                <span className={styles.noteTitle}>{limitTitle(plan.productLimit as number, plan.name)}</span>
                <span className={styles.noteLine}>{limitLine(next.name, next.productLimit as number)}</span>
              </div>
              <a className={`${ownerStyles.btn} ${styles.noteBtn}`} href={`/dashboard/${store.slug}/settings/plan`}>
                {W.changePlan}
              </a>
            </div>
          ) : atLimit ? (
            // Approved 29 Dec: the plan with no bigger open plan (Middle) gets the note with no button.
            <div role="status" className={styles.note}>
              <SMIcon name="warning" />
              <div className={styles.noteText}>
                <span className={styles.noteTitle}>{limitTitle(plan.productLimit as number, plan.name)}</span>
                <span className={styles.noteLine}>{limitLineLast}</span>
              </div>
            </div>
          ) : null}
          <section className={styles.tableCard} aria-label={W.title}>
            <div className={styles.scroll}>
              <table className={styles.t}>
                <thead>
                  <tr>
                    <th scope="col">{W.colProduct}</th>
                    <th scope="col" className={styles.num}>
                      {W.colPrice}
                    </th>
                    <th scope="col" className={styles.num}>
                      {W.colStock}
                    </th>
                    <th scope="col">{W.colStatus}</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div className={styles.product}>
                          {p.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={p.imageUrl} alt="" className={styles.thumb} />
                          ) : (
                            <span aria-hidden="true" className={styles.thumb} />
                          )}
                          <a href={`${base}/${p.id}`} className={styles.name}>
                            {p.name}
                          </a>
                        </div>
                      </td>
                      <td className={styles.num}>{formatRand(p.priceCents)}</td>
                      <td className={styles.num}>{p.stock}</td>
                      <td>
                        {p.active ? (
                          <span className={styles.tag}>
                            <SMIcon name="visibility" size={14} />
                            {W.inStore}
                          </span>
                        ) : (
                          <span className={`${styles.tag} ${styles.tagHidden}`}>
                            <SMIcon name="visibility_off" size={14} />
                            {W.hidden}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
      {saved ? <Toast>{saved.active ? savedShowing(saved.name) : savedHidden(saved.name)}</Toast> : null}
      {sp.changed === "price" ? <Toast>{W.priceChanged}</Toast> : null}
      {sp.changed === "1" ? <Toast>{W.changesSaved}</Toast> : null}
    </AppFrame>
  );
}
