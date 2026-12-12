// Extra demo photos shown on a product page after its main and hover photo.
// Product rows carry only two photos (image + hoverImage), so additional
// gallery shots for the demo catalogue live here, keyed by product id.
// All photos are free to use under the Unsplash License (sources in CHANGELOG.md).

const EXTRA_PHOTOS: Record<string, string[]> = {
  // Static Crew Knit: a stack of knits
  p5: ["https://images.unsplash.com/photo-1646270968802-6bad28659329?w=700&q=80"],
  // Grid Beanie: a second beanie shot
  p6: ["https://images.unsplash.com/photo-1775805043561-832a11d75870?w=700&q=80"],
};

/** Every photo for a product page: main, hover, then any extra demo photos, without repeats. */
export function galleryFor(product: {
  id: string;
  image?: string | null;
  hoverImage?: string | null;
}): string[] {
  const all = [product.image, product.hoverImage, ...(EXTRA_PHOTOS[product.id] ?? [])];
  return all.filter((src, i): src is string => Boolean(src) && all.indexOf(src) === i);
}
