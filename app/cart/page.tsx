// Sir Miyaki — /cart route (spec 0016, globalized in 0023). The <CartProvider>
// and <CartDrawer> now live in app/layout.tsx so the bag is openable from the
// header on every route and shares ONE server-authoritative cart state. This
// route therefore renders just the page view, consuming that global context.
import { CartPageView } from "./CartPageView";

export default function CartRoute() {
  return <CartPageView />;
}
