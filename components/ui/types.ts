// Sir Miyaki — shared atom types. Mirror the shapes the prototype atoms consume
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
  lowStock?: number;
  soldOut?: boolean;
  cat?: string;
}

export interface SMSize {
  label: string;
  stock: number;
}

/** Drop-aware AddToCart phases (README §Interactions). */
export type DropPhase = "teaser" | "notify" | "live" | "soldout";
