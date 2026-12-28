// The Instagram story picture that Share your store's Instagram tile saves
// (SH-story-grocery, SH-story-kgosi, SH-story-light): 1080 x 1920, in the store's own
// colours. The page behind is the store's background, the thin top bar and
// the band at the foot are its main colour, and the small label and the rule
// under the name are its accent. A missing or broken colour is Kgosi's own,
// as the store pages treat it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { safeHex } from "@/lib/shop/theme";
import { contrastRatio, passes } from "@/lib/shop/readable";

export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;

/** The cream text on the band at the foot, and the dark text that takes its
 *  place when the store's main colour is too light for it (SH-story-light). */
export const STORY_BAND_LIGHT = "#F3EEE4";
export const STORY_BAND_DARK = "#1E2A24";

export interface StoryColours {
  background: string;
  primary: string;
  accent: string;
  /** Text on the band: cream, or dark when cream reads below 4.5 to 1 on the
   *  main colour (the colour engine's own check). */
  bandText: string;
}

type StoryColourSource = { colorPrimary: string | null; colorAccent: string | null; colorBackground: string | null };

export function storyColours(store: StoryColourSource): StoryColours {
  const primary = safeHex(store.colorPrimary, "#1F4D3A").toUpperCase();
  return {
    background: safeHex(store.colorBackground, "#F3EEE4").toUpperCase(),
    primary,
    accent: safeHex(store.colorAccent, "#B8954F").toUpperCase(),
    bandText: passes(contrastRatio(STORY_BAND_LIGHT, primary)) ? STORY_BAND_LIGHT : STORY_BAND_DARK,
  };
}

const FONT_DIR = join(process.cwd(), "lib", "documents", "fonts");

/** The two fonts the picture draws with: Instrument Serif 400 and JetBrains Mono 500. */
export function storyFonts() {
  return [
    { name: "Instrument Serif", data: readFileSync(join(FONT_DIR, "InstrumentSerif-Regular.ttf")), weight: 400 as const, style: "normal" as const },
    { name: "JetBrains Mono", data: readFileSync(join(FONT_DIR, "JetBrainsMono-Medium.ttf")), weight: 500 as const, style: "normal" as const },
  ];
}
