// Kgosi — shared atom types. Mirror the shapes the prototype atoms consume
// (designs/components/commerce.jsx + storefront.jsx). These match the SM_API
// catalogue shape so screens can bind without transformation.
import type { TagTone } from "./Tag";

export interface SMProduct {
  id: string;
  name: string;
  collection: string;
  price: number;
  compareAt?: number;
  image: string;
  hoverImage?: string;
  tag?: string;
  tagTone?: TagTone;
  /** A second, light label beside tag (HD-home's "Big item"). */
  badge?: string;
  lowStock?: number;
  /** The low-stock tag's own words ("Only 1"); missing says "Only N left". */
  lowStockLabel?: string;
  soldOut?: boolean;
  cat?: string;
  /** Product type (tees, sneakers, bags…); see lib/catalog SM_PRODUCT_TYPES. */
  type?: string;
  /** When the piece was added (ISO date), for the "Newest" sort. */
  createdAt?: string;
  /** Size labels that still have stock (list endpoint only). */
  sizes?: string[];
  /** True when price and compareAt are in cents (a Kgosi store's products). */
  cents?: boolean;
}

export interface SMSize {
  label: string;
  stock: number;
}

/** Drop-aware AddToCart phases (README §Interactions). */
export type DropPhase = "teaser" | "notify" | "live" | "soldout";
