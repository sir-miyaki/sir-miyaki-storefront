// Sir Miyaki — font wiring.
// Self-hosts the three locked type roles + Material Symbols Outlined via
// next/font/google (Next downloads + serves the font files itself at build,
// replacing the prototype's Google Fonts CDN @import). Each font exposes a CSS
// variable consumed by the semantic --font-* tokens in app/globals.css.
//
//   Instrument Serif → --font-instrument-serif  (display, single 400 weight)
//   Archivo          → --font-archivo            (body + uppercase buttons)
//   JetBrains Mono   → --font-jetbrains-mono     (prices/sizes/eyebrows/countdown)
//
// Material Symbols Outlined is an icon (ligature) font that next/font/google
// does not expose a typed loader for, so it is loaded via a stylesheet <link>
// in app/layout.tsx and surfaced through --font-material-symbols in globals.css.

import { Instrument_Serif, Archivo, JetBrains_Mono } from "next/font/google";

export const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-instrument-serif",
});

export const archivo = Archivo({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  display: "swap",
  variable: "--font-archivo",
});

export const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
  variable: "--font-jetbrains-mono",
});

/** Combined class list to apply on <html> so the --font-* vars are in scope. */
export const fontVariables = [
  instrumentSerif.variable,
  archivo.variable,
  jetbrainsMono.variable,
].join(" ");

/** Material Symbols Outlined stylesheet (loaded via <link> in the root layout). */
export const MATERIAL_SYMBOLS_HREF =
  "https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=block";
