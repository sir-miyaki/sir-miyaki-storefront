// Kgosi — the "verified" icon the PDF stamp draws, as its outline.
//
// Taken from the site's own icon font (public/fonts/material-symbols-outlined.woff2,
// character U+EF76): PDF readers don't apply an icon font's ligatures, and the
// font is in a form (WOFF2) that can't be embedded as it is. The outline lives in
// code, not read from public/ at run time: a server file that reads public/ makes
// the build copy part of public/ into its bundle (see docs/playbook/lessons.md).
// __tests__/plan-documents.test.ts checks it still matches the font.

/** The icon's outline (SVG path data, in font units, y up). */
export const VERIFIED_PATH =
  "M344 60L268 188L124 220L138 368L40 480L138 592L124 740L268 772L344 900L480 842L616 900L692 772L836 740L822 592L920 480L822 368L836 220L692 188L616 60L480 118ZM378 162L480 206L584 162L640 258L750 284L740 396L814 480L740 566L750 678L640 702L582 798L480 754L376 798L320 702L210 678L220 566L146 480L220 396L210 282L320 258ZM480 480L480 480L480 480L480 480L480 480L480 480L480 480L480 480L480 480L480 480L480 480L480 480L480 480L480 480L480 480L480 480L480 480L480 480L480 480L480 480ZM438 338L664 564L608 622L438 452L352 536L296 480Z";
/** The font's units per em. */
export const VERIFIED_EM = 960;
/** Where CSS puts the baseline in a 1em line: the font's ascent and descent
 *  centred in the line, so half the difference below the ascent. */
export const VERIFIED_BASELINE = 960;
