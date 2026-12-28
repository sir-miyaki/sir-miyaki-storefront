// Settings, Look (designs TH-look, TH-look-fallback, TH-look-off,
// TH-look-custom and their phone versions): what the "Your dashboard" panel
// says about a store's colours, the main-colour swatches, the colour codes,
// the font choices and the preview. Pure, with no server code, so the Look
// form can use it in the browser (lib/dashboard/look.ts saves).
//
// The swatches are the store's own colour (first, while it isn't one of the
// four), Forest, Ink, Clay and Indigo with the values the designs draw, and
// Custom colours, where the owner types three #RRGGBB codes.
import type { Store } from "@prisma/client";
import { formatRand } from "@/lib/plans";
import { frameColours, KGOSI_FRAME_COLOURS, onKgosiColours } from "@/lib/platform/frame-colours";
import { contrastRatio, dashboardColours, ratioLabel } from "@/lib/shop/readable";
import { fontPairing, safeHex, type FontPairing } from "@/lib/shop/theme";

export const PRESETS = [
  { name: "Forest", hex: "#1F4D3A" },
  { name: "Ink", hex: "#1E2A24" },
  { name: "Clay", hex: "#8C5A3C" },
  { name: "Indigo", hex: "#2F4A6B" },
] as const;

/** The Fonts list. The drawn choice is "Instrument Serif and Archivo"; the
 *  other two are worded the same way, heading font first. */
export const LOOK_FONTS: { id: FontPairing; label: string; heading: string }[] = [
  { id: "classic", label: "Instrument Serif and Archivo", heading: "var(--font-display)" },
  { id: "modern", label: "Archivo", heading: "var(--font-sans)" },
  { id: "mono", label: "JetBrains Mono and Archivo", heading: "var(--font-mono)" },
];

const KGOSI = { primary: "#1F4D3A", accent: "#B8954F", background: "#F3EEE4" };

export type LookStore = Pick<Store, "colorPrimary" | "colorAccent" | "colorBackground" | "fontPairing">;

/** The store's saved look, with any broken value read as Kgosi's. */
export interface SavedLook {
  primary: string;
  accent: string;
  background: string;
  font: FontPairing;
}

export function savedLook(store: LookStore): SavedLook {
  return {
    primary: safeHex(store.colorPrimary, KGOSI.primary).toUpperCase(),
    accent: safeHex(store.colorAccent, KGOSI.accent).toUpperCase(),
    background: safeHex(store.colorBackground, KGOSI.background).toUpperCase(),
    font: fontPairing(store.fontPairing),
  };
}

const isPreset = (hex: string) => PRESETS.some((p) => p.hex === hex.toUpperCase());

export interface Swatch {
  hex: string;
  label: string;
}

/** The main-colour swatches, the store's own colour first. */
export function swatches(saved: SavedLook): Swatch[] {
  const presets = PRESETS.map((p) => ({ hex: p.hex, label: p.name }));
  if (isPreset(saved.primary)) return presets;
  return [{ hex: saved.primary, label: `${capital(colourWord(saved.primary))}, your colour` }, ...presets];
}

/** The Custom colours swatch's value (TH-look-custom). */
export const CUSTOM = "custom";

/** A colour code as TH-look-custom takes it: #RRGGBB, saved upper case. */
/** TH-look-code-error: under a colour code that isn’t # and 6 letters or numbers. */
export const COLOUR_CODE_ERROR = "Use # and 6 letters or numbers, like #7A2E4A.";

export function colourCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return /^#[0-9A-Fa-f]{6}$/.test(v) ? v.toUpperCase() : null;
}

/** The colours an owner may save: the swatches. */
export function allowedPrimary(saved: SavedLook, value: unknown): string | null {
  if (typeof value !== "string") return null;
  const hex = value.toUpperCase();
  return swatches(saved).some((s) => s.hex === hex) ? hex : null;
}

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** A plain colour word for a #rrggbb colour, as TH-look-fallback says "your
 *  yellow": grey for colours with little colour in them, else by hue. */
export function colourWord(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const light = (max + min) / 2;
  const chroma = max - min;
  const sat = chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * light - 1));
  if (sat < 0.15 || chroma < 0.08) return "grey";
  let hue = max === r ? ((g - b) / chroma) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  hue = (hue * 60 + 360) % 360;
  if (hue < 15) return "red";
  if (hue < 40) return light < 0.45 ? "brown" : "orange";
  if (hue < 70) return "yellow";
  if (hue < 165) return "green";
  if (hue < 195) return "teal";
  if (hue < 260) return "blue";
  if (hue < 290) return "purple";
  if (hue < 345) return "pink";
  return "red";
}

export interface CheckLine {
  ok: boolean;
  text: string;
}

/** The "Your dashboard" panel for a picked main colour (TH-look or, when the
 *  colour is too light, TH-look-fallback). */
export interface DashboardPanel {
  adjusted: boolean;
  /** The "Your dashboard" switch (TH-look-off when false). */
  on: boolean;
  /** The three colour dots with their two lines. */
  dots: { hex: string; label: string; note: string }[];
  lines: CheckLine[];
  /** The store's colours as its dashboard would show them, for the switch,
   *  Save look and the preview (these follow the store even when the switch
   *  is off, as TH-look-off draws them). */
  shade: string;
  text: string;
}

/** The colours a pick shows: the main colour, accent and background. */
export interface LookColours {
  primary: string;
  accent: string;
  background: string;
}

/** TH-look-off: the dashboard in Kgosi's own colours. */
function offPanel(store: { shade: string; text: string }): DashboardPanel {
  return {
    adjusted: false,
    on: false,
    shade: store.shade,
    text: store.text,
    dots: [
      { hex: KGOSI_FRAME_COLOURS.primary, label: "Main colour", note: `${KGOSI_FRAME_COLOURS.primary} · Kgosi forest` },
      { hex: KGOSI_FRAME_COLOURS.metal, label: "Accent", note: `${KGOSI_FRAME_COLOURS.metal} · Kgosi brass` },
      { hex: KGOSI_FRAME_COLOURS.text, label: "Background", note: `${KGOSI_FRAME_COLOURS.text} · Kgosi bone` },
    ],
    lines: [{ ok: true, text: "Your store keeps its own colours. Only your dashboard uses Kgosi’s." }],
  };
}

export function dashboardPanel(colours: LookColours, on = true): DashboardPanel {
  const { primary, accent, background } = colours;
  const source = { colorPrimary: primary, colorAccent: accent, colorBackground: background };
  const frame = frameColours(source);
  if (!on) return offPanel({ shade: frame.primary, text: frame.text });
  const kgosi = onKgosiColours(source);
  const checked = dashboardColours(source);
  const mainRatio = kgosi ? contrastRatio(frame.text, frame.primary) : checked.mainRatio;
  const hoverRatio = contrastRatio(frame.text, frame.hover);

  if (!kgosi && checked.adjusted) {
    const word = colourWord(primary);
    return {
      adjusted: true,
      on: true,
      shade: frame.primary,
      text: frame.text,
      dots: [
        { hex: primary, label: "Your main colour", note: `${primary} · used in your store` },
        { hex: frame.primary, label: "Used in your dashboard", note: `${frame.primary} · a darker shade` },
        { hex: background, label: "Background", note: background },
      ],
      lines: [
        { ok: false, text: `Light text on your ${word} reads at ${ratioLabel(mainRatio)} to 1. That’s too light to read comfortably, so we couldn’t use it as it is.` },
        { ok: true, text: `Your dashboard uses a darker shade of the same ${word} instead. It reads at ${ratioLabel(checked.shadeRatio)} to 1, and anything from 4.5 to 1 passes.` },
        { ok: true, text: `Your store keeps your exact ${word}. Only the dashboard uses the darker shade.` },
      ],
    };
  }
  return {
    adjusted: false,
    on: true,
    shade: frame.primary,
    text: frame.text,
    dots: [
      { hex: primary, label: "Main colour", note: primary },
      { hex: accent, label: "Accent", note: accent },
      { hex: background, label: "Background", note: background },
    ],
    lines: [
      { ok: true, text: `Light text on your main colour reads at ${ratioLabel(mainRatio)} to 1. Anything from 4.5 to 1 passes.` },
      { ok: true, text: `The highlighted menu item reads at ${ratioLabel(hoverRatio)} to 1.` },
      { ok: true, text: "If a colour you pick later is too light, your dashboard uses a darker shade of it and tells you here." },
    ],
  };
}

/** The two products in the preview: the store's own, or the drawn samples. */
export interface PreviewItem {
  name: string;
  price: string;
}

// The approved screens' samples (28 Dec), from the Grocery demo.
const SAMPLES: PreviewItem[] = [
  { name: "Seasonal fruit box", price: "R189" },
  { name: "Strawberries", price: "R45" },
];

export function previewItems(products: { name: string; priceCents: number }[]): PreviewItem[] {
  const own = products.slice(0, 2).map((p) => ({ name: p.name, price: formatRand(p.priceCents) }));
  return [...own, ...SAMPLES.slice(own.length)];
}

