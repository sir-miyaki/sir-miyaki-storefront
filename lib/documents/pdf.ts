// Kgosi — the PDF of a document (an invoice or a receipt).
//
// Draws the same A4 page as the shared document page on screen
// (components/documents/DocumentPage.tsx, desktop layout, approved designs
// DOC-*, 19 Dec): the brand and the title with its number; who it is from and
// to; the strip of facts; the lines and the total; the stamp; the note. Every
// size, gap and colour is the design's, in CSS pixels, turned into PDF points
// at 0.75pt per pixel, so the 794px design page is exactly an A4 page.
//
// Text is drawn with the site's own fonts, embedded from lib/documents/fonts
// (scripts/fetch-pdf-fonts.mjs), the "verified" icon with the site's icon font
// (public/fonts), and the Kgosi seal from the picture emails use
// (public/email/kgosi-seal.png). Text is only ever drawn as text: nothing in a
// document is read as markup, and the file holds no links or scripts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as fontkit from "fontkit";
import PDFDocument from "pdfkit";
import { DOC_COLOURS, type DocumentSpec } from "@/components/documents/spec";

/** PDF points per CSS pixel: 794px (the design page) is A4's 595.5pt. */
export const PT = 0.75;

const ROOT = process.cwd();
const FONT_DIR = join(ROOT, "lib", "documents", "fonts");

/** The design's fonts, as the PDF names them, with their files and the
 *  height CSS gives a line at `line-height: normal` (ascent + descent, in em,
 *  from each font's own metrics) and the ascent, to place the baseline. */
export const PDF_FONTS = {
  serif: { file: join(FONT_DIR, "InstrumentSerif-Regular.ttf"), ascent: 0.99, lineHeight: 1.3 },
  sans: { file: join(FONT_DIR, "Archivo-Regular.ttf"), ascent: 0.878, lineHeight: 1.088 },
  sansBold: { file: join(FONT_DIR, "Archivo-SemiBold.ttf"), ascent: 0.878, lineHeight: 1.088 },
  mono: { file: join(FONT_DIR, "JetBrainsMono-Regular.ttf"), ascent: 1.02, lineHeight: 1.32 },
  monoBold: { file: join(FONT_DIR, "JetBrainsMono-SemiBold.ttf"), ascent: 1.02, lineHeight: 1.32 },
} as const;
type FontKey = keyof typeof PDF_FONTS;

/** The site's icon font (Material Symbols Outlined, public/fonts). */
const ICON_FONT = join(ROOT, "public", "fonts", "material-symbols-outlined.woff2");
/** The "verified" icon's character in that font (its ligature's target). */
export const VERIFIED = 0xef76;

const SEAL_FILE = join(ROOT, "public", "email", "kgosi-seal.png");
/** The seal picture is 120 x 134 pixels; the design draws it 36px wide. */
const SEAL_RATIO = 134 / 120;

// Read once per server: the files never change while it runs.
let cache: { fonts: Record<FontKey, Buffer>; seal: Buffer; verified: { path: string; em: number; baseline: number } } | null = null;
function files() {
  if (!cache) {
    const fonts = Object.fromEntries(
      (Object.keys(PDF_FONTS) as FontKey[]).map((k) => [k, readFileSync(PDF_FONTS[k].file)]),
    ) as Record<FontKey, Buffer>;
    // The icon is drawn as its outline, straight from the font: PDF readers
    // don't apply an icon font's ligatures, and the font is compressed in a
    // form (WOFF2) that can't be embedded as it is.
    const icons = fontkit.create(readFileSync(ICON_FONT)) as fontkit.Font;
    const glyph = icons.glyphForCodePoint(VERIFIED);
    if (!glyph || glyph.id === 0) throw new Error("pdf: the icon font has no verified icon");
    cache = {
      fonts,
      seal: readFileSync(SEAL_FILE),
      // CSS centres the font's ascent and descent in the 1em line, so the
      // baseline sits half the difference below the ascent.
      verified: {
        path: glyph.path.toSVG(),
        em: icons.unitsPerEm,
        baseline: (icons.unitsPerEm - (icons.ascent - icons.descent)) / 2 + icons.ascent,
      },
    };
  }
  return cache;
}

// The design's numbers, in CSS pixels (DocumentPage.tsx and its CSS module).
const PAGE_W = 794;
const PAD = 48;
const GAP = 28;
const INNER = PAGE_W - PAD * 2;

export interface PdfOptions {
  /** When the document was made, written into the file (defaults to now). */
  createdAt?: Date;
  /** Leave the page streams uncompressed (tests read the text). */
  uncompressed?: boolean;
}

/** The document as a one-page A4 PDF. */
export function renderDocumentPdf(spec: DocumentSpec, options: PdfOptions = {}): Promise<Buffer> {
  const { fonts, seal, verified } = files();
  const created = options.createdAt ?? new Date();
  const doc = new PDFDocument({
    size: "A4",
    margin: 0,
    compress: !options.uncompressed,
    autoFirstPage: true,
    // Start with one of our own fonts: pdfkit would otherwise load its built-in
    // Helvetica from files that the server bundle doesn't carry.
    font: PDF_FONTS.sans.file,
    info: {
      Title: `${spec.title} ${spec.number}`,
      Author: "Kgosi",
      Creator: "Kgosi",
      Producer: "Kgosi",
      CreationDate: created,
      ModDate: created,
    },
  });
  for (const k of Object.keys(PDF_FONTS) as FontKey[]) doc.registerFont(k, fonts[k]);

  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const W = doc.page.width;
  const H = doc.page.height;
  // The page: paper with the design's 1px border and 2px corners.
  doc.rect(0, 0, W, H).fill(DOC_COLOURS.paper);
  doc
    .lineWidth(1 * PT)
    .roundedRect(0.5 * PT, 0.5 * PT, W - 1 * PT, H - 1 * PT, 2 * PT)
    .stroke(DOC_COLOURS.line);

  /** Draws one line box of text with its top at `top` (px); returns its height (px). */
  const text = (
    value: string,
    x: number,
    top: number,
    o: { font: FontKey; size: number; color: string; width?: number; align?: "left" | "right"; lineHeight?: number; spacing?: number; upper?: boolean },
  ): number => {
    const f = PDF_FONTS[o.font];
    const lineH = o.lineHeight ?? f.lineHeight;
    // CSS puts the glyphs' own height in the middle of the line box.
    const half = ((lineH - f.lineHeight) * o.size) / 2;
    doc.font(o.font).fontSize(o.size * PT).fillColor(o.color);
    const shown = o.upper ? value.toUpperCase() : value;
    const width = (o.width ?? INNER) * PT;
    const lineGap = (lineH - f.lineHeight) * o.size * PT;
    const h = doc.heightOfString(shown, { width, lineGap, characterSpacing: (o.spacing ?? 0) * PT });
    doc.text(shown, x * PT, (top + half) * PT, {
      width,
      align: o.align ?? "left",
      lineGap,
      characterSpacing: (o.spacing ?? 0) * PT,
      lineBreak: true,
    });
    return h / PT;
  };
  const rule = (y: number, x = PAD, w = INNER) => {
    doc.rect(x * PT, y * PT, w * PT, 1 * PT).fill(DOC_COLOURS.line);
  };

  let y = PAD;

  // 1. The brand on the left; the title and number on the right.
  const sealW = 36;
  const sealH = spec.brand.kind === "kgosi" ? sealW * SEAL_RATIO : 26;
  if (spec.brand.kind === "kgosi") {
    doc.image(seal, PAD * PT, y * PT, { width: sealW * PT });
  } else {
    text(spec.brand.name, PAD, y, { font: "serif", size: 26, color: DOC_COLOURS.heading, lineHeight: 1, width: INNER / 2 });
  }
  const titleH = text(spec.title, PAD, y, { font: "serif", size: 44, color: DOC_COLOURS.heading, lineHeight: 1, align: "right" });
  const numberH = text(spec.number, PAD, y + titleH + 6, { font: "mono", size: 13, color: DOC_COLOURS.heading, align: "right" });
  y += Math.max(sealH, titleH + 6 + numberH) + GAP;

  // 2. Who it is from and to: two columns, 16px apart.
  const colW = (INNER - 16) / 2;
  let partiesH = 0;
  spec.parties.forEach((p, i) => {
    const x = PAD + i * (colW + 16);
    let top = y;
    top += text(p.label, x, top, { font: "sans", size: 16, color: DOC_COLOURS.body, width: colW }) + 4;
    top += text(p.name, x, top, { font: "sansBold", size: 16, color: DOC_COLOURS.heading, width: colW }) + 4;
    top += text(p.detail, x, top, { font: "sans", size: 13, color: DOC_COLOURS.body, width: colW });
    partiesH = Math.max(partiesH, top - y);
  });
  y += partiesH + GAP;

  // 3. The facts: a strip between two lines, 14px inside, facts 32px apart.
  rule(y);
  let factsTop = y + 1 + 14;
  let x = PAD;
  let rowH = 0;
  for (const f of spec.facts) {
    doc.font("sans").fontSize(16 * PT);
    const labelW = doc.widthOfString(f.label) / PT;
    doc.font("mono").fontSize(13 * PT);
    const valueW = doc.widthOfString(f.value) / PT;
    const w = Math.ceil(Math.max(labelW, valueW)) + 1;
    if (x > PAD && x + w > PAD + INNER) {
      factsTop += rowH + 32;
      x = PAD;
      rowH = 0;
    }
    const lh = text(f.label, x, factsTop, { font: "sans", size: 16, color: DOC_COLOURS.body, width: w });
    const vh = text(f.value, x, factsTop + lh + 2, { font: "mono", size: 13, color: DOC_COLOURS.heading, width: w });
    rowH = Math.max(rowH, lh + 2 + vh);
    x += w + 32;
  }
  const factsBottom = factsTop + rowH + 14;
  rule(factsBottom);
  y = factsBottom + 1 + GAP;

  // 4. The lines, each 12px top and bottom with a line under it, then the
  // total. A table cell centres its text, so the shorter of the two moves
  // down by half the difference.
  const measure = (value: string, font: FontKey, size: number, width = INNER) => {
    doc.font(font).fontSize(size * PT);
    return doc.heightOfString(value, { width: width * PT }) / PT;
  };
  const row = (label: string, amount: string, pad: number, labelFont: FontKey, labelSize: number, amountFont: FontKey, amountSize: number) => {
    const labelH = measure(label, labelFont, labelSize, INNER * 0.7);
    const amountH = measure(amount, amountFont, amountSize);
    const h = Math.max(labelH, amountH);
    text(label, PAD, y + pad + (h - labelH) / 2, { font: labelFont, size: labelSize, color: DOC_COLOURS.heading, width: INNER * 0.7 });
    text(amount, PAD, y + pad + (h - amountH) / 2, { font: amountFont, size: amountSize, color: DOC_COLOURS.heading, align: "right" });
    return h + pad * 2;
  };
  for (const l of spec.lines) {
    const h = row(l.label, l.amount, 12, "sans", 14, "mono", 13);
    rule(y + h);
    y += h + 1;
  }
  y += row(spec.total.label, spec.total.amount, 14, "sansBold", 16, "monoBold", 16) + GAP;

  // 5. The stamp: a 2px box with 2px corners, 8px by 12px inside, the icon and the words 8px apart.
  doc.font("sansBold").fontSize(12 * PT);
  const stampText = spec.stamp.toUpperCase();
  const letter = 0.1 * 12;
  const stampTextW = doc.widthOfString(stampText, { characterSpacing: letter * PT }) / PT;
  const iconSize = 18;
  const stampTextH = 12 * PDF_FONTS.sansBold.lineHeight;
  const innerH = Math.max(iconSize, stampTextH);
  const stampW = 2 + 12 + iconSize + 8 + stampTextW + 12 + 2;
  const stampH = 2 + 8 + innerH + 8 + 2;
  doc
    .lineWidth(2 * PT)
    .roundedRect((PAD + 1) * PT, (y + 1) * PT, (stampW - 2) * PT, (stampH - 2) * PT, 2 * PT)
    .stroke(DOC_COLOURS.stamp);
  // The icon, 18px: its em box sits in the middle of the line, outline drawn
  // in font units (y up) scaled to the page (y down).
  const iconTop = y + 10 + (innerH - iconSize) / 2;
  const unit = (iconSize / verified.em) * PT;
  doc.save();
  doc.translate((PAD + 14) * PT, iconTop * PT + verified.baseline * unit);
  doc.scale(unit, -unit);
  doc.path(verified.path).fill(DOC_COLOURS.stamp);
  doc.restore();
  text(stampText, PAD + 14 + iconSize + 8, y + 10 + (innerH - stampTextH) / 2, {
    font: "sansBold",
    size: 12,
    color: DOC_COLOURS.stamp,
    spacing: letter,
    width: stampTextW + 2,
  });
  y += stampH + GAP;

  // 6. The note in small grey type.
  text(spec.note, PAD, y, { font: "sans", size: 12, color: DOC_COLOURS.muted, lineHeight: 1.6 });

  doc.end();
  return done;
}
