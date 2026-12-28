// Kgosi — cart context provider (spec 0016).
//
// Holds the server-authoritative cart state + the global drawer open flag, and
// exposes mutations that all route through lib/cart-client (the swappable seam,
// finalized in spec 0023). Every mutation re-renders from the SERVER response —
// the client never recomputes money/totals beyond display.
//
// Mounting: this provider + <CartDrawer> are designed to wrap the whole app so
// the drawer can be opened from anywhere (e.g. the header bag icon). Today it is
// mounted by the /cart route (see app/cart/page.tsx). Wiring it globally — into
// app/layout.tsx with a header trigger — is a shared-layout change deferred to
// the integration step (see page.tsx note).
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cartClient, type CartState } from "@/lib/cart-client";

const EMPTY: CartState = { lines: [], subtotal: 0, shipping: 0, total: 0 };

/** How a cart shows money and where its buttons go. The shop's own cart uses
 *  every default; a Kgosi store's cart passes its own. */
export interface CartMeta {
  /** Money is in cents (R12.50 shown as such), not whole rand. */
  cents?: boolean;
  checkoutHref?: string;
  cartHref?: string;
  shopHref?: string;
  /** Free-shipping goal for the progress bar; null hides the bar. */
  freeShipThreshold?: number | null;
  /** Small print under the drawer's checkout button. */
  drawerNote?: string;
  /** "On orders of R1,500 or more" when a Kgosi store gives free delivery
   *  from an amount (Settings > Delivery, OS-delivery); shown under Shipping. */
  freeDeliveryLine?: string;
  /** Small print under the order summary. */
  summaryNote?: string;
  /** Largest quantity a line may have. */
  maxQtyFor?: (lineId: string) => number;
}

export interface CartContextValue {
  cart: CartState;
  /** True until the first GET resolves. */
  loading: boolean;
  /** True while any mutation is in flight (disables steppers/remove). */
  busy: boolean;
  /** Last mutation error message, if any (e.g. sold-out mid-session). */
  error: string | null;
  /** Total item count (sum of line qtys) — for the header badge. */
  count: number;
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  refresh: () => Promise<void>;
  add: (input: { productId: string; size: string; qty?: number }) => Promise<void>;
  setQty: (lineId: string, qty: number) => Promise<void>;
  remove: (lineId: string) => Promise<void>;
  /** Display settings; the shop's own defaults when absent. */
  meta?: CartMeta;
}

/** Shared with the store cart (components/storefront/StoreCartProvider). */
export const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartState>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    try {
      const next = await cartClient.get();
      if (mounted.current) setCart(next);
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : "Could not load your bag.");
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Wrap a mutation: track busy + surface errors, always re-render from server.
  const run = useCallback(async (op: () => Promise<CartState>) => {
    if (mounted.current) {
      setBusy(true);
      setError(null);
    }
    try {
      const next = await op();
      if (mounted.current) setCart(next);
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, []);

  const add = useCallback(
    (input: { productId: string; size: string; qty?: number }) =>
      run(() => cartClient.add(input)),
    [run]
  );
  const setQty = useCallback(
    (lineId: string, qty: number) => run(() => cartClient.setQty(lineId, qty)),
    [run]
  );
  const remove = useCallback(
    (lineId: string) => run(() => cartClient.remove(lineId)),
    [run]
  );

  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const count = cart.lines.reduce((n, l) => n + l.qty, 0);

  const value: CartContextValue = {
    cart,
    loading,
    busy,
    error,
    count,
    drawerOpen,
    openDrawer,
    closeDrawer,
    refresh,
    add,
    setQty,
    remove,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

/** Read the cart context. Throws if used outside a <CartProvider>. */
export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within a <CartProvider>.");
  return ctx;
}
