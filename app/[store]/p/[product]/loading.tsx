// Shown while this store page loads, in the original shop's look.
import { StoreSkeleton } from "@/components/storefront/StoreSkeleton";

export default function Loading() {
  return <StoreSkeleton kind="product" />;
}
