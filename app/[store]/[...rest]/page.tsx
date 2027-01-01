// Any other address under a store opens the store's own 404 page
// (app/[store]/not-found.tsx: GR-404 for a Grocery store).
import { notFound } from "next/navigation";

export default function StoreUnknownPage(): never {
  notFound();
}
