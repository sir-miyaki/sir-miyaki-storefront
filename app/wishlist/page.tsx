// Sir Miyaki — Wishlist, route /wishlist (spec 0020).
// Saved-pieces grid with remove + empty state. Wishlist is client/local state
// (product ids in localStorage) per the prototype — no backend endpoint yet.
import type { Metadata } from "next";
import { WishlistScreen } from "./WishlistScreen";
import { brandTitle, getBrand } from "@/lib/brand";

export const metadata: Metadata = {
  title: brandTitle("Wishlist"),
  description: `Your saved ${getBrand().name} pieces.`,
};

export default function WishlistPage() {
  return <WishlistScreen />;
}
