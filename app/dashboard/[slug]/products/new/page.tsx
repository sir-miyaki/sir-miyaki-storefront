// /dashboard/<slug>/products/new
import type { Metadata } from "next";
import { AppShell, ui } from "@/components/platform/AppShell";
import { requireStoreAccess } from "@/lib/platform";
import { storeNav } from "@/lib/dashboard/nav";
import { saveProductAction } from "../../../actions";
import { ProductForm } from "../../../_components/ProductForm";

export const metadata: Metadata = { title: "Add a product · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function NewProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { viewer, role, store } = await requireStoreAccess(slug, undefined, `/dashboard/${slug}/products/new`);
  const action = saveProductAction.bind(null, store.slug, null);
  return (
    <AppShell area={store.name} nav={storeNav(store.slug, role)} who={viewer.email}>
      <div className={ui.stack}>
        <p>
          <a href={`/dashboard/${store.slug}/products`}>Back to products</a>
        </p>
        <h1 className={ui.h1}>Add a product</h1>
        <section className={ui.card}>
          <ProductForm
            action={action}
            submitLabel="Add product"
            initial={{ name: "", description: "", category: "", price: "", compareAt: "", imageUrl: "", stock: "0", active: true }}
          />
        </section>
      </div>
    </AppShell>
  );
}
