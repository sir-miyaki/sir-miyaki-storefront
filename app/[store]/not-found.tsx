// A store's own 404, inside its header and footer: GR-404 (canvas 2,
// approved) for a Grocery store, else the site's older 404. Next gives a
// not-found page no params, so the store comes from the path the middleware
// passes on (x-kgosi-path).
import type { Metadata } from "next";
import { headers } from "next/headers";
import { GroceryNotFound } from "@/components/storefront/help/HelpPages";
import { isShelfKind, aislesHref, shelfBase } from "@/lib/shop/grocery";
import { loadStore } from "@/lib/shop/store";
import SiteNotFound from "../not-found";

export const metadata: Metadata = { title: "Page not found" };

export default async function StoreNotFound() {
  const path = (await headers()).get("x-kgosi-path") ?? "";
  const slug = path.split("/")[1] ?? "";
  let name = "";
  try {
    name = decodeURIComponent(slug);
  } catch {
    // A broken address: no store.
  }
  const store = name ? await loadStore(name) : null;
  if (store && isShelfKind(store.kind)) return <GroceryNotFound shopHref={aislesHref(store.slug, shelfBase(store.kind))} homeHref={`/${store.slug}`} />;
  return <SiteNotFound />;
}
