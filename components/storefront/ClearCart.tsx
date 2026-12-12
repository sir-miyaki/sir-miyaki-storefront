"use client";
import { useEffect } from "react";
import { writeCart } from "@/lib/shop/cart";

/** Empties the store's cart once its order is paid. */
export function ClearCart({ slug }: { slug: string }) {
  useEffect(() => writeCart(slug, []), [slug]);
  return null;
}
