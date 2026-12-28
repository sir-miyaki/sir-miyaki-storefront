// Settings, Look's logo (TH-look-logo, TH-look-logo-error): which files can be
// a store's logo. Pure, so the Look form and the save share it.
//
// A PNG (its first eight bytes are PNG's signature) or an SVG under 1 MB. An
// SVG is refused if it could run anything or load anything from elsewhere:
// script, foreignObject, on* attributes, javascript: and any href, src or
// url() that isn't a link inside the file. The logo is also only ever shown
// through <img> and served with a sandboxing policy (app/api/logos).

export const LOGO_MAX_BYTES = 1024 * 1024;
export const LOGO_TYPES = ["image/png", "image/svg+xml"] as const;
export type LogoType = (typeof LOGO_TYPES)[number];

/** TH-look-logo-error's words, for every file that can't be used. */
export const LOGO_ERROR = "That file can’t be used. Choose a PNG or SVG under 1 MB.";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function isPng(bytes: Uint8Array): boolean {
  return bytes.length > PNG_SIGNATURE.length && PNG_SIGNATURE.every((b, i) => bytes[i] === b);
}

/** Whether an SVG's text is safe to keep: see the note at the top. */
export function safeSvg(text: string): boolean {
  const t = text.replace(/^\uFEFF/, "").trimStart();
  if (!/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(t)) return false;
  if (/<!DOCTYPE|<!ENTITY/i.test(t)) return false;
  if (/<\s*(script|foreignObject|iframe|embed|object|use)\b/i.test(t)) return false;
  if (/[\s"'/]on[a-z]+\s*=/i.test(t)) return false;
  if (/javascript\s*:|data\s*:\s*text|vbscript\s*:/i.test(t)) return false;
  if (/@import/i.test(t)) return false;
  // Every href, xlink:href and src must point inside the file.
  for (const m of t.matchAll(/(?:^|[\s"'])(?:xlink:)?(?:href|src)\s*=\s*(["']?)([^"'\s>]*)\1/gi)) {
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

/** The policy an SVG logo is served with: it loads nothing and is sandboxed. */
export const SVG_POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
