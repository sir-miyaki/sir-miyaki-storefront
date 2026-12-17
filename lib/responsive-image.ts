// Phone-sized copies of photos from the Unsplash image service, so a phone
// downloads a photo near its own screen width instead of the full desktop one.
// The picture shown is the same photo at the same crop; only its pixel size
// changes. Any other address (an owner's upload) is left as it is.

const UNSPLASH_HOST = "images.unsplash.com";
export const RESPONSIVE_WIDTHS = [480, 828, 1200, 1600] as const;

function unsplashUrl(src: string): URL | null {
  try {
    const url = new URL(src);
    return url.protocol === "https:" && url.hostname === UNSPLASH_HOST ? url : null;
  } catch {
    return null;
  }
}

/** Settings that fix a crop or height: changing only the width would change the crop. */
const CROP_PARAMS = ["h", "fit", "crop", "rect", "ar"];

/** A srcset of phone to desktop widths for an Unsplash photo, or undefined. */
export function unsplashSrcSet(src: string): string | undefined {
  const base = unsplashUrl(src);
  if (!base) return undefined;
  if (CROP_PARAMS.some((k) => base.searchParams.has(k))) return undefined;
  return RESPONSIVE_WIDTHS.map((w) => {
    const u = new URL(base.toString());
    u.searchParams.set("w", String(w));
    return `${u.toString()} ${w}w`;
  }).join(", ");
}
