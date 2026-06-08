// Sir Miyaki — /checkout route (spec 0017). The multi-step checkout, bound to the
// server-authoritative cart (CartProvider, spec 0016) and the checkout seam
// (SM_API.createCheckout → POST /api/checkout, spec 0008/0023). The provider now
// lives in app/layout.tsx (spec 0023), so this route consumes the global cart.
import { CheckoutPageView } from "./CheckoutPageView";

export default function CheckoutRoute() {
  return <CheckoutPageView />;
}
