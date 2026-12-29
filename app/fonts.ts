// Kgosi — font wiring.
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
// That stylesheet and its font file are Google's own, saved under public/fonts
// (see scripts/fetch-icon-font.mjs) so the site serves them itself.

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

/**
 * Every Material Symbols icon the site shows. The stylesheet asks Google for
 * only these, so the icon font is about 32 KB instead of 4 MB, while the icons
 * themselves (shape, weight, fill) look exactly as before. Add a name here
 * when you use a new icon: `npm run style:check` fails on any icon not listed.
 * Keep the list in alphabetical order (Google requires it).
 */
export const ICON_NAMES = [
  "ac_unit",
  "add",
  "add_business",
  "add_photo_alternate",
  "apparel",
  "arrow_back",
  "arrow_downward",
  "arrow_forward",
  "arrow_upward",
  "auto_awesome",
  "bakery_dining",
  "block",
  "bolt",
  "call",
  "cancel",
  "category",
  "chat",
  "check",
  "check_box",
  "check_box_outline_blank",
  "check_circle",
  "checkroom",
  "chevron_right",
  "cleaning_services",
  "close",
  "content_copy",
  "cookie",
  "credit_card",
  "dashboard",
  "delete",
  "description",
  "done_all",
  "download",
  "drag_indicator",
  "eco",
  "egg",
  "error",
  "event",
  "expand_less",
  "expand_more",
  "face",
  "favorite",
  "forum",
  "forward_to_inbox",
  "grid_view",
  "grocery",
  "group",
  "history",
  "hourglass_top",
  "image",
  "info",
  "inventory",
  "inventory_2",
  "laptop",
  "link",
  "local_drink",
  "local_florist",
  "local_shipping",
  "location_on",
  "lock",
  "mail",
  "mark_email_read",
  "menu",
  "notifications",
  "nutrition",
  "open_in_new",
  "palette",
  "payments",
  "person",
  "photo_camera",
  "progress_activity",
  "radio_button_checked",
  "radio_button_unchecked",
  "receipt_long",
  "refresh",
  "remove",
  "schedule",
  "science",
  "search",
  "sell",
  "set_meal",
  "settings",
  "share",
  "shopping_bag",
  "show_chart",
  "smartphone",
  "spa",
  "storefront",
  "straighten",
  "support_agent",
  "table_rows",
  "tablet",
  "thumb_up",
  "tour",
  "verified",
  "view_list",
  "visibility",
  "visibility_off",
  "warning",
  "workspace_premium",
] as const;

/**
 * The icons a store's own pages can show (app/[store]/..., and the shopper
 * parts they render). Store pages load a smaller copy of the same font that
 * holds only these, so a shopper's phone downloads a few KB instead of the
 * whole set before the hero photo can paint. Same family, same axes and the
 * same Google file, so the icons look exactly as before. `npm run
 * style:check` fails on a store-page icon missing here. Keep it in
 * alphabetical order (Google requires it); every name must also be in
 * ICON_NAMES.
 */
export const STORE_ICON_NAMES = [
  "add",
  "arrow_back",
  "arrow_forward",
  "check",
  "close",
  "favorite",
  "grid_view",
  "laptop",
  "lock",
  "menu",
  "notifications",
  "person",
  "refresh",
  "remove",
  "schedule",
  "search",
  "shopping_bag",
  "view_list",
] as const;

/**
 * Where scripts/fetch-icon-font.mjs gets the icon font: Google's Material
 * Symbols Outlined stylesheet, with all its axes. The script adds the
 * ICON_NAMES above and display=block, exactly as the site used to ask Google.
 */
export const MATERIAL_SYMBOLS_SOURCE =
  "https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200";

/**
 * Material Symbols Outlined stylesheet (loaded via <link> in the root layout).
 * The site serves Google's own stylesheet and font file itself, saved under
 * public/fonts by scripts/fetch-icon-font.mjs, so a phone doesn't open two
 * extra connections to Google before the page can show.
 */
export const MATERIAL_SYMBOLS_HREF = "/fonts/material-symbols-outlined.css";

/** The store pages' smaller copy (STORE_ICON_NAMES), saved beside the full one. */
export const STORE_SYMBOLS_HREF = "/fonts/material-symbols-outlined-store.css";
