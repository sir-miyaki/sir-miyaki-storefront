// Settings, Look's logo (TH-look-logo, TH-look-logo-error): which files can be
// a store's logo. Pure, so the Look form and the save share it.
//
// A PNG (its first eight bytes are PNG's signature) or an SVG under 1 MB. An
// SVG is refused if it could run anything or load anything from elsewhere:
// script, foreignObject, use, image, animate and the like (with any prefix),
// on* attributes, javascript:, CSS escapes, entities, CDATA, image-set() and
// any href, src or url() that isn't a link inside the file. A PNG must have
// its IHDR chunk. The logo is also only ever shown
// through <img> and served with a sandboxing policy (app/api/logos).

export const LOGO_MAX_BYTES = 1024 * 1024;
export const LOGO_TYPES = ["image/png", "image/svg+xml"] as const;
export type LogoType = (typeof LOGO_TYPES)[number];

/** TH-look-logo-error's words, for every file that can't be used. */
export const LOGO_ERROR = "That file can’t be used. Choose a PNG or SVG under 1 MB.";
/** TH-look-logo-error-shown: the same, while a logo is showing, which stays. */
export const LOGO_ERROR_KEPT = `${LOGO_ERROR} Your current logo stays.`;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const IHDR = [0x49, 0x48, 0x44, 0x52];

/** PNG's signature, then its IHDR chunk (length 13, a width and height above
 *  0), so HTML or anything else behind a bare signature isn't kept as a PNG. */
export function isPng(bytes: Uint8Array): boolean {
  if (bytes.length < 33 || !PNG_SIGNATURE.every((b, i) => bytes[i] === b)) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8) !== 13 || !IHDR.every((b, i) => bytes[12 + i] === b)) return false;
  return view.getUint32(16) > 0 && view.getUint32(20) > 0;
}

// Tag names that run, embed or load anything, with any namespace prefix
// (<svg:script>, <x:use>), in any case.
const BAD_TAG =
  /<\s*(?:[\w-]+:)?(?:script|foreignObject|iframe|embed|object|use|image|feImage|animate|animateMotion|animateTransform|set|handler|listener)\b/i;

/** Whether an SVG's text is safe to keep: see the note at the top. */
export function safeSvg(text: string): boolean {
  const t = text.replace(/^\uFEFF/, "").trimStart();
  if (!/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(t)) return false;
  // No NULs (a UTF-16 file read as UTF-8), DOCTYPE, entities or CDATA, which
  // could hide what the checks below look for.
  if (t.includes("\0") || /<!DOCTYPE|<!ENTITY|<!\[CDATA\[/i.test(t)) return false;
  // No character references such as &#117; (they spell "u" inside style= or href=).
  if (/&#/.test(t)) return false;
  // No backslash anywhere: CSS escapes (u\72l(, @\69mport) spell what is refused.
  if (t.includes("\\")) return false;
  if (BAD_TAG.test(t)) return false;
  if (/[\s"'/]on[a-z]+\s*=/i.test(t)) return false;
  if (/javascript\s*:|data\s*:\s*text|vbscript\s*:/i.test(t)) return false;
  if (/@import|image-set\s*\(/i.test(t)) return false;
  // Every href or src, with any prefix (xlink:, foo:), must point inside the file.
  for (const m of t.matchAll(/(?:^|[\s"'])(?:[\w-]+:)?(?:href|src)\s*=\s*(["']?)([^"'\s>]*)\1/gi)) {
    if (!m[2].startsWith("#")) return false;
  }
  for (const m of t.matchAll(/url\(\s*(["']?)([^"')]*)\1\s*\)/gi)) {
    if (!m[2].trim().startsWith("#")) return false;
  }
  return true;
}

/** The file's type if it can be a logo, else null. */
export function logoType(bytes: Uint8Array): LogoType | null {
  if (bytes.length === 0 || bytes.length >= LOGO_MAX_BYTES) return null;
  if (isPng(bytes)) return "image/png";
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  return safeSvg(text) ? "image/svg+xml" : null;
}

/** A file name fit to show: no folders or odd characters, at most 80 long. */
export function cleanLogoName(name: unknown, type: LogoType): string {
  const base = typeof name === "string" ? name.split(/[\\/]/).pop() ?? "" : "";
  const clean = base.replace(/[^\w.\- ]+/g, "").trim().slice(0, 80);
  return clean || (type === "image/png" ? "logo.png" : "logo.svg");
}

/** "SVG · 18 KB", as TH-look-logo writes it. */
export function logoSizeLabel(type: string, size: number): string {
  const kind = type === "image/png" ? "PNG" : "SVG";
  const kb = Math.max(1, Math.round(size / 1024));
  return `${kind} · ${kb} KB`;
}

/** A logo chosen on Settings, Look, as the store's logoUrl holds it. */
export const LOGO_PATH_RE = /^\/api\/logos\/[A-Za-z0-9_-]{1,40}\?v=\d{1,15}$/;

/** Whether a logoUrl is this store's own chosen logo (never another store's). */
export function isOwnLogoPath(storeId: string, url: string | null | undefined): boolean {
  return typeof url === "string" && url.startsWith(`/api/logos/${storeId}?v=`) && LOGO_PATH_RE.test(url);
}

/** The policy an SVG logo is served with: it loads nothing and is sandboxed. */
export const SVG_POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
