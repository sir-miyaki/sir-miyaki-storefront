// Sir Miyaki — Search, route /search (spec 0021, README §12).
// Hosts the spotlight SearchOverlay. The product pool is fetched once through
// the SM_API seam (mock now, real /api/products fetch in spec 0023) and handed
// to the overlay, which filters it client-side by name + collection.
//
// NOTE: the prototype opened this overlay from the header search icon as a
// global toggle. The shared app shell (components/shell/Header.tsx) is outside
// this spec's edit scope, so search is mounted as a dedicated route here; the
// overlay's close routes back to the previous screen. Pointing the header
// search icon at /search (currently /shop) is a one-line shell change deferred
// to whoever owns the shell.

import type { Metadata } from "next";
import { SM_API } from "@/lib/sm-api";
import { SearchOverlay } from "./SearchOverlay";
import { brandTitle, getBrand } from "@/lib/brand";

export const metadata: Metadata = {
  title: brandTitle("Search"),
  description: `Search the ${getBrand().name} collection by name or chapter.`,
};

export default async function SearchPage() {
  const pool = await SM_API.getProducts();
  return <SearchOverlay pool={pool} />;
}
