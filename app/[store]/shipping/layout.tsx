// Answers "not found" (404) for the shipping page of a store with no contact
// email, which has no such page. The check runs here, outside the page's
// loading outline: once that outline starts streaming, the status is fixed at
// 200. The page makes the same check.
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { loadStore } from "@/lib/shop/store";
import { safeEmail } from "@/lib/shop/theme";
import { isGroceryKind } from "@/lib/shop/grocery";

export default async function ShippingGuard({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ store: string }>;
}) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the store layout's break page instead.
  // A Grocery store's page (GR-shipping) needs no email.
  if (store.status === "open" && !isGroceryKind(store.kind) && !safeEmail(store.contactEmail)) notFound();
  return children;
}
