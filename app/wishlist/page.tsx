// Sir Miyaki — Wishlist, route /wishlist (spec 0020).
// Saved-pieces grid with remove + empty state. Wishlist is client/local state
// (product ids in localStorage) per the prototype — no backend endpoint yet.
import type { Metadata } from "next";
import { WishlistScreen } from "./WishlistScreen";

export const metadata: Metadata = {
  title: "Wishlist — Sir Miyaki",
  description: "Your saved Sir Miyaki pieces.",
};

export default function WishlistPage() {
  return <WishlistScreen />;
}
