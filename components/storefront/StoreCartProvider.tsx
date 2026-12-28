// A Kgosi store's cart, served through the original shop's cart context so the
// original CartDrawer, cart page and AddToCart flow render it unchanged.
//
// The cart lives in the browser (lib/shop/cart: product ids, sizes and
// quantities only). Names, photos and prices come from the store's current
// products, and the server prices every order again at checkout.
"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { CartContext, type CartContextValue, type CartMeta } from "@/app/cart/CartProvider";
import { MAX_QTY, addToCart, setCartQty } from "@/lib/shop/cart";
import { cartState, resolveLines, type ViewProduct } from "@/lib/shop/view";
import { freeDeliveryLine } from "@/lib/dashboard/delivery-lines";
import { useCart as useStoredCart } from "./useCart";

/** Splits a line id (`productId|size`) back into its parts. */
function splitLineId(lineId: string): { productId: string; size: string } {
  const at = lineId.indexOf("|");
  return at < 0 ? { productId: lineId, size: "" } : { productId: lineId.slice(0, at), size: lineId.slice(at + 1) };
}

export interface StoreCartProviderProps {
  slug: string;
  products: ViewProduct[];
  deliveryCents: number;
  /** Orders worth this much or more get free delivery (null: always charge). */
  freeDeliveryFromCents?: number | null;
  /** False while the store can't take orders: the cart still works, checkout says so. */
  children: ReactNode;
}

export function StoreCartProvider({ slug, products, deliveryCents, freeDeliveryFromCents = null, children }: StoreCartProviderProps) {
  const { lines, ready } = useStoredCart(slug);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resolved = useMemo(() => resolveLines(lines, products), [lines, products]);
  const cart = useMemo(() => cartState(resolved, deliveryCents, freeDeliveryFromCents), [resolved, deliveryCents, freeDeliveryFromCents]);
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const maxFor = useCallback(
    (productId: string, size: string) => {
      const p = byId.get(productId);
      if (!p) return 0;
      const stock = p.sizes.length > 0 ? (p.sizes.find((s) => s.label === size)?.stock ?? 0) : size === "" ? p.stock : 0;
      return Math.max(0, Math.min(MAX_QTY, stock));
    },
    [byId],
  );

  const add = useCallback(
    async ({ productId, size, qty = 1 }: { productId: string; size: string; qty?: number }) => {
      const max = maxFor(productId, size);
      if (max < 1) {
        setError("That one is sold out.");
        return;
      }
      setError(null);
      addToCart(slug, productId, size, qty, max);
    },
    [slug, maxFor],
  );

  const setQty = useCallback(
    async (lineId: string, qty: number) => {
      const { productId, size } = splitLineId(lineId);
      setError(null);
      setCartQty(slug, productId, size, qty, Math.max(1, maxFor(productId, size)));
    },
    [slug, maxFor],
  );

  const remove = useCallback(
    async (lineId: string) => {
      const { productId, size } = splitLineId(lineId);
      setError(null);
      setCartQty(slug, productId, size, 0);
    },
    [slug],
  );

  const meta: CartMeta = useMemo(
    () => ({
      cents: true,
      checkoutHref: `/${slug}/checkout`,
      cartHref: `/${slug}/cart`,
      shopHref: `/${slug}/shop`,
      freeShipThreshold: null,
      freeDeliveryLine: freeDeliveryFromCents ? freeDeliveryLine(freeDeliveryFromCents) : undefined,
      drawerNote: "Pay on PayFast's secure page",
      summaryNote: "Secure payment on PayFast",
      maxQtyFor: (lineId: string) => {
        const { productId, size } = splitLineId(lineId);
        return Math.max(1, maxFor(productId, size));
      },
    }),
    [slug, maxFor, freeDeliveryFromCents],
  );

  const value: CartContextValue = {
    cart,
    loading: !ready,
    busy: false,
    error,
    count: cart.lines.reduce((n, l) => n + l.qty, 0),
    drawerOpen,
    openDrawer: () => setDrawerOpen(true),
    closeDrawer: () => setDrawerOpen(false),
    refresh: async () => {},
    add,
    setQty,
    remove,
    meta,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
