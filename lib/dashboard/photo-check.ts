// Add product and Edit product's photos (FD-form "JPG, PNG or WebP.",
// FD-uploading, FD-edit): which files can be a product photo. Pure, so the
// form and the upload share it, as the Look logo's checks do (logo-check.ts).
//
// The file's own bytes decide its type, never its name or the browser's word:
// a JPG starts FF D8 FF and holds an SOF marker, a PNG has PNG's signature and
// its IHDR chunk (isPng), a WebP is a RIFF file whose form type is WEBP with a
// VP8, VP8L or VP8X chunk. Anything else, an empty file or one of 5 MB or
// more, is refused. Photos are only ever shown through <img> and served as
// their checked type with nosniff (app/api/product-photos).
import { isPng } from "./logo-check";

export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type PhotoType = (typeof PHOTO_TYPES)[number];
/** What the file chooser offers (the browser's hint only; the bytes decide). */
export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";
/** The cover and up to eight more (lib/dashboard/products.ts MAX_GALLERY). */
export const MAX_PHOTOS = 9;

const ascii = (bytes: Uint8Array, from: number, text: string) => [...text].every((c, i) => bytes[from + i] === c.charCodeAt(0));

export function isJpeg(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return false;
  // A start-of-frame marker (SOF0 to SOF15, not DHT C4, JPG C8 or DAC CC) must follow.
  for (let i = 2; i + 1 < bytes.length; i++) {
    if (bytes[i] !== 0xff) continue;
    const m = bytes[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return true;
  }
  return false;
}

export function isWebp(bytes: Uint8Array): boolean {
  if (bytes.length < 16 || !ascii(bytes, 0, "RIFF") || !ascii(bytes, 8, "WEBP")) return false;
  return ascii(bytes, 12, "VP8 ") || ascii(bytes, 12, "VP8L") || ascii(bytes, 12, "VP8X");
}

/** The file's type if it can be a product photo, else null. */
export function photoType(bytes: Uint8Array): PhotoType | null {
  if (bytes.length === 0 || bytes.length >= PHOTO_MAX_BYTES) return null;
  if (isJpeg(bytes)) return "image/jpeg";
  if (isPng(bytes)) return "image/png";
  if (isWebp(bytes)) return "image/webp";
  return null;
}

const PHOTO_PATH_RE = /^\/api\/product-photos\/([a-z0-9]{1,40})$/;

/** A photo's address on this site, the way products keep it. */
export function photoPath(id: string): string {
  return `/api/product-photos/${id}`;
}

/** The photo id in one of our own photo addresses, else null. */
export function photoIdOf(url: string): string | null {
  return PHOTO_PATH_RE.exec(url)?.[1] ?? null;
}
