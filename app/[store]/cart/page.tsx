// A store's cart page: the original shop's cart page (CartPageView), reading the
// store's cart. The drawer is already mounted by the store's layout.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadStore } from "@/lib/shop/store";
import { CartPageView } from "@/app/cart/CartPageView";

export const metadata: Metadata = { title: "Cart" };

export default async function CartPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  return <CartPageView withDrawer={false} />;
}
