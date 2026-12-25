// What every Kgosi document holds, and its colours: shared by the page on
// screen (DocumentPage) and the PDF (lib/documents/pdf.ts), so both draw the
// same approved design (DOC-*, approved 19 Dec). Plain module: no React, no CSS.

export const DOC_COLOURS = {
  paper: "#FFFDF8",
  line: "#DDD2BE",
  heading: "#1E2A24",
  body: "#3A4740",
  muted: "#6E746C",
  stamp: "#1F4D3A",
} as const;

export type DocumentBrand = { kind: "kgosi" } | { kind: "store"; name: string };

export interface DocumentParty {
  /** "From", "To", "Received from". */
  label: string;
  name: string;
  /** The line under the name, e.g. "kgosi.shop/streetwear" or an address. */
  detail: string;
}

export interface DocumentFact {
  label: string;
  value: string;
}

export interface DocumentLine {
  label: string;
  amount: string;
}

export interface DocumentSpec {
  brand: DocumentBrand;
  /** "Invoice" or "Receipt". */
  title: string;
  /** e.g. "KGB-0042". */
  number: string;
  parties: [DocumentParty, DocumentParty];
  facts: DocumentFact[];
  lines: DocumentLine[];
  /** The last, bold row, e.g. { label: "Total", amount: "R1,035" }. */
  total: DocumentLine;
  /** The stamp under the lines, e.g. "Paid in full on 01 Dec 2026". */
  stamp: string;
  note: string;
}
