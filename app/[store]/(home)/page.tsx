// A store's home page in the original shop's design (components/storefront/StoreHome).
import { notFound } from "next/navigation";
import { activeProducts, loadStore } from "@/lib/shop/store";
import { safeImageSrc } from "@/lib/shop/theme";
import { storeCategories, toSMProduct } from "@/lib/shop/view";
import { StoreHome } from "@/components/storefront/StoreHome";
import { joinListAction } from "../list-actions";

export default async function StoreHomePage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const products = await activeProducts(store.id);
  return (
    <StoreHome
      slug={store.slug}
      name={store.name}
      kind={store.kind}
      tagline={store.tagline}
      about={store.about}
      heroImage={safeImageSrc(store.heroImageUrl)}
      products={products.map(toSMProduct)}
      categories={storeCategories(products)}
      descriptions={Object.fromEntries(products.map((p) => [p.id, p.description]))}
      joinAction={joinListAction.bind(null, store.slug)}
    />
  );
}
