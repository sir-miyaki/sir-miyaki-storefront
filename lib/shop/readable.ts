// The readability check behind "your dashboard uses your store colours"
// (designs TH-look, TH-look-fallback, TH-overview-fallback). Pure module.
//
// The owner dashboard paints its side menu and buttons in the store's main
// colour, with the store's light background colour as the text on it. When that
// text would read below 4.5 to 1, the dashboard uses a darker shade of the same
// colour instead: each try keeps 10% less of every red, green and blue channel
// (rounded down) until the text passes. The store itself keeps the exact colour.
//
// Checked against the approved design: Sunflower yellow #E7B83A under #FFFDF5
// text reads 1.8 to 1, so the dashboard uses #8A6E22 (4.8 to 1), with #876C21
// for hover.
import { luminance, safeHex } from "@/lib/shop/theme";

/** The lowest contrast that passes (WCAG AA for normal text). */
export const READABLE_RATIO = 4.5;

/** Text colour when the store's background is too dark to sit on its colour. */
export const LIGHT_TEXT = "#FFFDF5";

// The helpers below expect valid #rrggbb input; dashboardColours checks the
// store's values with safeHex before using them.
const toHex = (channels: number[]) =>
  `#${channels.map((c) => c.toString(16).padStart(2, "0").toUpperCase()).join("")}`;

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** WCAG contrast ratio between two #rrggbb colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** True when text at this contrast passes (4.5 to 1 or more). */
export function passes(ratio: number): boolean {
  return ratio >= READABLE_RATIO;
}

/** A ratio as people read it on the Look page: one decimal, "4.8". */
export function ratioLabel(ratio: number): string {
  return (Math.round(ratio * 10) / 10).toFixed(1);
}

/** Keep `keep` (0 to 1) of every channel, rounded down. */
export function scaleColour(hex: string, keep: number): string {
  return toHex(channels(hex).map((c) => Math.floor(c * keep + 1e-9)));
}

/**
 * Hover shade for a dashboard colour: 98% of every channel, rounded. (Pure
 * black stays black; the owner palettes have no black.)
 */
export function hoverShade(hex: string): string {
  return toHex(channels(hex).map((c) => Math.round(c * 0.98)));
}

export interface DashboardColourSource {
  colorPrimary: string | null | undefined;
  colorBackground: string | null | undefined;
  /** A hover shade the store set for its exact colour (demo stores do). */
  colorPrimaryHover?: string | null;
}

export interface DashboardColours {
  /** The store's own colour, exactly as the store uses it. */
  main: string;
  /** Text on the dashboard colour. */
  text: string;
  /** The colour the dashboard uses: `main`, or a darker shade of it. */
  shade: string;
  hover: string;
  /** Contrast of `text` on `main`, and on `shade`. */
  mainRatio: number;
  shadeRatio: number;
  /** True when `main` was too light and the dashboard uses a darker shade. */
  adjusted: boolean;
}

const DEFAULT_PRIMARY = "#1F4D3A";
const DEFAULT_BACKGROUND = "#F3EEE4";

/** Dashboard colours for a store, with the readability fallback. */
export function dashboardColours(store: DashboardColourSource): DashboardColours {
  const main = safeHex(store.colorPrimary, DEFAULT_PRIMARY).toUpperCase();
  const background = safeHex(store.colorBackground, DEFAULT_BACKGROUND).toUpperCase();
  const text = luminance(background) > 0.4 ? background : LIGHT_TEXT;
  const mainRatio = contrastRatio(text, main);

  let shade = main;
  for (let step = 1; !passes(contrastRatio(text, shade)) && step <= 10; step += 1) {
    shade = scaleColour(main, (10 - step) / 10);
  }
  const adjusted = shade !== main;
  // The store's own hover is used only for its exact colour, and only when the
  // text still reads on it.
  const ownHover = safeHex(store.colorPrimaryHover, "").toUpperCase();
  const hover = !adjusted && ownHover && passes(contrastRatio(text, ownHover)) ? ownHover : hoverShade(shade);
  return { main, text, shade, hover, mainRatio, shadeRatio: contrastRatio(text, shade), adjusted };
}
