// Answers "not found" (404) for a product the store doesn't have. The check
// runs here, outside the page's loading outline: once that outline starts
// streaming, the status is fixed at 200, so a missing product must be caught
// first. The store's home outline lives in app/[store]/(home) for the same
// reason. The page makes the same check and reads the product itself
// (activeProduct is cached for the request).
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { activeProduct, decodeParam, loadStore } from "@/lib/shop/store";

export default async function ProductGuard({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ store: string; product: string }>;
}) {
  const { store: slug, product: raw } = await params;
  const store = await loadStore(slug);
  const productSlug = decodeParam(raw);
  if (!store || !productSlug) notFound();
  // A store on hold shows the store layout's break page instead.
  if (store.status === "open" && !(await activeProduct(store.id, productSlug))) notFound();
  return children;
}
