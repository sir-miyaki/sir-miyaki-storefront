// Sir Miyaki — cart-connected header (spec 0023 shell wiring).
//
// Bridges the global <CartProvider> to the presentational <Header>: it reads the
// live item count for the bag badge and opens the global cart drawer when the bag
// icon is clicked (instead of navigating to /cart). Client component so it can
// consume the cart context; kept thin so Header stays a pure presentational port.
"use client";

import { useCart } from "@/app/cart/CartProvider";
import { Header } from "./Header";

export function HeaderConnected() {
  const { count, openDrawer } = useCart();
  return <Header cartCount={count} onBag={openDrawer} />;
}

export default HeaderConnected;
