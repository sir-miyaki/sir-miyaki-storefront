// The shared start of every step 15 help page: the Grocery store from the
// address, or a 404. A store on hold shows the layout's GR-onhold instead, so
// the page draws nothing then. Server only.
import { notFound } from "next/navigation";
import { helpOpen, helpStore } from "./store-help";
import type { StorefrontStore } from "./store";

export async function helpPage(slug: string): Promise<StorefrontStore | null> {
  const store = await helpStore(slug);
  if (!store) notFound();
  return helpOpen(store) ? store : null;
}
