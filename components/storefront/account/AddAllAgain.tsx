"use client";
// GN-order-detail's "Add all to bag again": the order's lines that can be
// added now go into the bag (same product and size add up, never past stock),
// then the bag opens. The same rule as GN-buyagain's "Add your last order again".
import { useRouter } from "next/navigation";
import { SMIcon } from "@/components/ui/SMIcon";
import { withRecipe, type BagItem } from "../recipes/AddRecipeToBag";
import { useCart } from "../useCart";

export function AddAllAgain({ slug, items, className }: { slug: string; items: BagItem[]; className: string }) {
  const router = useRouter();
  const { lines, ready, save } = useCart(slug);
  return (
    <button
      type="button"
      className={className}
      disabled={!ready}
      onClick={() => {
        save(withRecipe(lines, items));
        router.push(`/${slug}/cart`);
      }}
    >
      <SMIcon name="replay" size={16} />
      Add all to bag again
    </button>
  );
}
