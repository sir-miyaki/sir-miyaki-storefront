// Sir Miyaki — Wishlist screen, route /wishlist (spec 0020).
// Verbatim port of WishlistPage from designs/components/conversion.jsx: a
// PageHead ("Saved — N pieces" / "Wishlist"), an empty state ("Nothing saved
// yet" → Browse the collection), and a ProductCard grid where each card carries
// a top-right remove (×) button.
//
// Wishlist is CLIENT-SIDE state (localStorage product ids; see useWishlist) — no
// backend endpoint exists yet. Saved ids resolve against SM_API.getProducts()
// (the seam), so the grid reflects whatever the catalogue returns.
//
// Responsive: 1 column at ~360px, 2-up at 460px, 3-up at 720px (the prototype's
// fixed 4-col grid scaled to the mobile-first breakpoint contract).
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ProductCard, Kicker, SMButton, SMIcon, type SMProduct } from "@/components/ui";
import { SM_API } from "@/lib/sm-api";
import { useWishlist } from "./useWishlist";

export function WishlistScreen() {
  const router = useRouter();
  const { ids, remove } = useWishlist();
  const [catalogue, setCatalogue] = useState<SMProduct[]>([]);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadError(false);
    SM_API.getProducts()
      .then((list) => {
        if (active) setCatalogue(list);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // `ids === null` while hydrating from localStorage → treat as empty for count.
  const saved = ids ?? [];
  const list = catalogue.filter((p) => saved.includes(p.id));

  const openProduct = (p: SMProduct) => router.push(`/product/${p.id}`);
  const goShop = () => router.push("/shop");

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
        {loadError ? (
          <div style={{ textAlign: "center", padding: "48px 0" }}>
            <Kicker style={{ display: "block", marginBottom: 16 }}>
              Couldn&apos;t load your saved pieces
            </Kicker>
            <SMButton variant="outline" onClick={() => router.refresh()}>
              Retry
            </SMButton>
          </div>
        ) : list.length === 0 ? (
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
                <ProductCard product={p} onOpen={openProduct} />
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

export default WishlistScreen;
