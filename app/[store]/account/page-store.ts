// The store behind a shopper-account page. Only stores whose shoppers can
// have accounts (lib/shop/account-kinds.ts: Grocery) have them, so any other
// kind is a 404; a store on hold shows the layout's break page, so its
// account pages draw nothing.
import { notFound } from "next/navigation";
import { loadStore } from "@/lib/shop/store";
import { isAccountKind } from "@/lib/shop/account-kinds";

export async function pageStore(slug: string): Promise<{ id: string; slug: string; name: string; kind: string } | null> {
  const store = await loadStore(slug);
  if (!store || !isAccountKind(store.kind)) notFound();
  if (store.status !== "open") return null;
  return { id: store.id, slug: store.slug, name: store.name, kind: store.kind };
}
