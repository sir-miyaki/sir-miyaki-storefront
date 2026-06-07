// Sir Miyaki — /cart route (spec 0016). The cart page + the global cart drawer,
// bound to the server-authoritative cart API (/api/cart) via the swappable
// lib/cart-client seam (finalized in spec 0023).
//
// MOUNTING NOTE: the drawer is meant to be globally available (openable from the
// header bag icon on any screen). That requires wrapping the app in <CartProvider>
// + mounting <CartDrawer> in app/layout.tsx and wiring the header trigger — a
// shared-layout/shell change that is intentionally NOT made here (this spec must
// not edit components/shell/** or app/layout.tsx). For now the provider + drawer
// are self-contained on this route so the cart + slide-over are fully functional;
// the global mount is a coordinated integration step (flagged for spec 0023).
import { CartProvider } from "./CartProvider";
import { CartPageView } from "./CartPageView";

export default function CartRoute() {
  return (
    <CartProvider>
      <CartPageView />
    </CartProvider>
  );
}
