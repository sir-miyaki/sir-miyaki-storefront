// A store's Wishlist page (/<slug>/wishlist), the original shop's WishlistScreen
// (app/wishlist/WishlistScreen.tsx, from designs/components/conversion.jsx): a
// masthead ("Saved — N pieces" / "Wishlist"), an empty state ("Nothing saved
// yet" → Browse the collection), and a ProductCard grid where each card carries
// a top-right remove (×) button.
//
// The saved list is product ids in this browser, one list per store (see
// lib/shop/wishlist). The products are the ones the server lists for the store
// on this request, so names and prices are never taken from the browser, and a
// product the owner removed or hid drops out (and out of the saved list).
//
// Responsive: 1 column at ~360px, 2-up at 460px, 3-up at 720px, as the original.
"use client";

import { useRouter } from "next/navigation";
import { Kicker, ProductCard, SMButton, SMIcon } from "@/components/ui";
import { productHref, type StoreItem } from "@/lib/shop/view";
import { useStoreWishlist } from "./useStoreWishlist";

export interface StoreWishlistProps {
  slug: string;
  /** The store's active products, read from the server for this page. */
  products: StoreItem[];
}

export function StoreWishlist({ slug, products }: StoreWishlistProps) {
  const router = useRouter();
  const { ids, ready, remove } = useStoreWishlist(
    slug,
    products.map((p) => p.id),
  );

  const list = products.filter((p) => ids.includes(p.id));
  const goShop = () => router.push(`/${slug}/shop`);

  return (
    <main>
      {/* PageHead (ported from account.jsx) */}
      <section style={{ padding: "48px var(--gutter) 0" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          <Kicker style={{ display: "block", marginBottom: 14 }}>
            Saved — {list.length} piece{list.length === 1 ? "" : "s"}
          </Kicker>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(40px, 6vw, 64px)",
              color: "var(--fg-heading)",
              margin: 0,
              lineHeight: 0.95,
            }}
          >
            Wishlist
          </h1>
        </div>
      </section>

      <section style={{ padding: "32px var(--gutter) 80px" }}>
        {/* Nothing until the saved list is read, so it never flashes "Nothing saved yet". */}
        {!ready ? null : list.length === 0 ? (
          <div style={{ textAlign: "center", padding: "48px 0" }}>
            <Kicker style={{ display: "block", marginBottom: 16 }}>Nothing saved yet</Kicker>
            <SMButton variant="outline" onClick={goShop}>
              Browse the collection
            </SMButton>
          </div>
        ) : (
          <div className="sm-wishlist-grid">
            {list.map((p) => (
              <div key={p.id} style={{ position: "relative" }}>
                <button
                  type="button"
                  onClick={() => remove(p.id)}
                  aria-label={`Remove ${p.name} from wishlist`}
                  style={{
                    position: "absolute",
                    top: 10,
                    right: 10,
                    zIndex: 2,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 44,
                    height: 44,
                    borderRadius: "var(--radius-pill)",
                    border: "1px solid var(--border-strong)",
                    background: "color-mix(in srgb, var(--bg-page) 70%, transparent)",
                    color: "var(--fg-heading)",
                    cursor: "pointer",
                    backdropFilter: "blur(6px)",
                  }}
                >
                  <SMIcon name="close" size={18} />
                </button>
                <ProductCard product={p} href={productHref(slug, p.slug)} />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Mobile-first responsive layer — 1col / 2-up @460 / 3-up @720. */}
      <style>{`
        .sm-wishlist-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 20px;
        }
        @media (min-width: 460px) {
          .sm-wishlist-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (min-width: 720px) {
          .sm-wishlist-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 24px;
          }
        }
      `}</style>
    </main>
  );
}

export default StoreWishlist;
