// A store's look on its storefront: colours (validated hex, Bone and Forest
// fallbacks), the font pairing, and safe links to its socials. Pure module.
import type { CSSProperties } from "react";

export const DEFAULT_COLORS = {
  primary: "#1F4D3A",
  accent: "#B8954F",
  background: "#F3EEE4",
} as const;

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function safeHex(value: string | null | undefined, fallback: string): string {
  return value && HEX_RE.test(value) ? value : fallback;
}

/** Relative luminance (WCAG) of a #rrggbb colour. */
export function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** Dark ink on light colours, light ink on dark ones. */
export function inkOn(hex: string): string {
  return luminance(hex) > 0.4 ? "#1B1F1C" : "#FAF7F1";
}

export type FontPairing = "classic" | "modern" | "mono";

export function fontPairing(value: string | null | undefined): FontPairing {
  return value === "modern" || value === "mono" ? value : "classic";
}

const HEADING_FONT: Record<FontPairing, string> = {
  classic: "var(--font-instrument-serif), Georgia, serif",
  modern: "var(--font-archivo), system-ui, sans-serif",
  mono: "var(--font-jetbrains-mono), ui-monospace, monospace",
};
const BODY_FONT = "var(--font-archivo), system-ui, sans-serif";

export interface ThemeSource {
  colorPrimary: string | null;
  colorAccent: string | null;
  colorBackground: string | null;
  fontPairing: string | null;
}

/** CSS custom properties for the storefront wrapper. */
export function themeStyle(store: ThemeSource): CSSProperties {
  const primary = safeHex(store.colorPrimary, DEFAULT_COLORS.primary);
  const accent = safeHex(store.colorAccent, DEFAULT_COLORS.accent);
  const background = safeHex(store.colorBackground, DEFAULT_COLORS.background);
  const pairing = fontPairing(store.fontPairing);
  return {
    "--sf-primary": primary,
    "--sf-on-primary": inkOn(primary),
    "--sf-accent": accent,
    "--sf-on-accent": inkOn(accent),
    "--sf-bg": background,
    "--sf-ink": inkOn(background),
    "--sf-heading-font": HEADING_FONT[pairing],
    "--sf-body-font": BODY_FONT,
    "--sf-heading-weight": pairing === "modern" ? "700" : "400",
  } as CSSProperties;
}

// ------------------------------------------------------------- links ----

/** https URL, at most 500 characters, or null. */
export function httpsUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = value.trim();
  if (v.length > 500 || !v.startsWith("https://")) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && u.hostname.includes(".") ? u.toString() : null;
  } catch {
    return null;
  }
}

/** WhatsApp number as international digits for wa.me (SA 0xx -> 27xx). */
export function whatsappDigits(value: string | null | undefined): string | null {
  if (!value) return null;
  let digits = value.replace(/[^\d]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith("0")) digits = `27${digits.slice(1)}`;
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

function socialUrl(value: string | null | undefined, host: string): string | null {
  if (!value) return null;
  const url = httpsUrl(value);
  if (url) {
    const h = new URL(url).hostname.toLowerCase();
    return h === host || h.endsWith(`.${host}`) ? url : null;
  }
  const handle = value.trim().replace(/^@/, "");
  return /^[A-Za-z0-9._-]{1,50}$/.test(handle) ? `https://www.${host}/${handle}` : null;
}

export function instagramUrl(value: string | null | undefined): string | null {
  return socialUrl(value, "instagram.com");
}

export function facebookUrl(value: string | null | undefined): string | null {
  return socialUrl(value, "facebook.com");
}

export function safeEmail(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = value.trim();
  return v.length <= 254 && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v) ? v : null;
}

/** An image source we're willing to render: https, or a path on this site. */
export function safeImageSrc(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = value.trim();
  if (v.startsWith("/") && !v.startsWith("//") && !v.includes("\\") && v.length <= 500 && !/[\s"'<>]/.test(v)) return v;
  return httpsUrl(v);
}

/**
 * Overrides of the original Kgosi shop tokens for an owner who picked their own
 * colours. With the default Bone and Forest colours (every demo store) this is
 * empty, so the store looks exactly like the original shop. A dark background
 * is ignored, because the original design is drawn for a light page.
 */
export function brandStyle(store: ThemeSource): CSSProperties {
  const out: Record<string, string> = {};
  const primary = safeHex(store.colorPrimary, DEFAULT_COLORS.primary);
  const accent = safeHex(store.colorAccent, DEFAULT_COLORS.accent);
  const background = safeHex(store.colorBackground, DEFAULT_COLORS.background);
  if (primary.toLowerCase() !== DEFAULT_COLORS.primary.toLowerCase()) {
    out["--primary"] = primary;
    out["--fg-on-primary"] = inkOn(primary);
  }
  if (accent.toLowerCase() !== DEFAULT_COLORS.accent.toLowerCase()) out["--accent"] = accent;
  if (background.toLowerCase() !== DEFAULT_COLORS.background.toLowerCase() && luminance(background) > 0.4) {
    out["--bg-page"] = background;
  }
  return out as CSSProperties;
}
