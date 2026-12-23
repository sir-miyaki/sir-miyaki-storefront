// The shared document page: every invoice and receipt Kgosi or a store makes
// (designs DOC-*, approved 19 Dec, e.g. DOC-plan-invoice and DOC-order-receipt)
// is this one A4 page, 794px wide, filled in. From the top: the brand (the
// Kgosi seal, or the store's name) and the document's title and number; who
// it is from and to; a strip of facts (number, date, what it covers); the
// lines and the total; a stamp (e.g. "Paid in full on 01 Dec 2026"); and a
// short note in small grey type. Values are copied from the approved design.
import type { CSSProperties } from "react";
import { KgosiSeal } from "@/components/brand/KgosiSeal";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "./DocumentPage.module.css";
import { DOC_COLOURS, type DocumentSpec } from "./spec";

export { DOC_COLOURS } from "./spec";
export type { DocumentBrand, DocumentFact, DocumentLine, DocumentParty, DocumentSpec } from "./spec";

const serif = "var(--font-display)";
const mono = "var(--font-mono)";
const sans = "var(--font-sans)";

// The labels ("From", "Invoice", "Date") carry a "kick" class in the approved
// design files that those files never style, so the approved pictures show
// them as plain body text: 16px Archivo in #3A4740. Built as the pictures show.
const plainLabel: CSSProperties = {};
// The same document shown inside the owner's Plan tab (the drawer in
// FP-billing) does style that class: 11px JetBrains Mono capitals.
const kickLabel: CSSProperties = { fontFamily: mono, fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", color: DOC_COLOURS.body };
const monoValue: CSSProperties = { fontFamily: mono, color: DOC_COLOURS.heading, fontSize: 13 };
const cell: CSSProperties = { padding: "12px 0", borderBottom: `1px solid ${DOC_COLOURS.line}` };

export function DocumentPage({ doc, labels = "plain" }: { doc: DocumentSpec; labels?: "plain" | "kick" }) {
  // The drawer's copy (labels "kick") follows the dashboard's 800px switch.
  const inDrawer = labels === "kick";
  const label = inDrawer ? kickLabel : plainLabel;
  return (
    <article
      aria-label={`${doc.title} ${doc.number}`}
      className={inDrawer ? `${styles.page} ${styles.at800}` : styles.page}
      style={{
        background: DOC_COLOURS.paper,
        border: `1px solid ${DOC_COLOURS.line}`,
        borderRadius: 2,
        display: "flex",
        flexDirection: "column",
        color: DOC_COLOURS.body,
        fontFamily: sans,
        fontSize: 16,
        lineHeight: "normal",
        maxWidth: 794,
        boxSizing: "border-box",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        {doc.brand.kind === "kgosi" ? (
          <KgosiSeal style={{ width: 36, height: "auto", display: "block" }} />
        ) : (
          <span style={{ font: `400 26px/1 ${serif}`, color: DOC_COLOURS.heading }}>{doc.brand.name}</span>
        )}
        <div style={{ textAlign: "right" }}>
          <div className={styles.title} style={{ fontFamily: serif, fontWeight: 400, lineHeight: 1, color: DOC_COLOURS.heading }}>
            {doc.title}
          </div>
          <div style={{ ...monoValue, marginTop: 6 }}>{doc.number}</div>
        </div>
      </div>
      <div className={styles.parties} style={{ display: "grid", gap: 16 }}>
        {doc.parties.map((p, i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={label}>{p.label}</span>
            <span style={{ color: DOC_COLOURS.heading, fontWeight: 600 }}>{p.name}</span>
            <span style={{ fontSize: 13 }}>{p.detail}</span>
          </div>
        ))}
      </div>
      <div
        className={styles.facts}
        style={{
          display: "flex",
          flexWrap: "wrap",
          padding: "14px 0",
          borderTop: `1px solid ${DOC_COLOURS.line}`,
          borderBottom: `1px solid ${DOC_COLOURS.line}`,
        }}
      >
        {doc.facts.map((f, i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={label}>{f.label}</span>
            <span style={monoValue}>{f.value}</span>
          </div>
        ))}
      </div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <tbody>
          {doc.lines.map((l, i) => (
            <tr key={`${i}-${l.label}`}>
              <td style={{ ...cell, fontSize: 14, color: DOC_COLOURS.heading }}>{l.label}</td>
              <td style={{ ...cell, ...monoValue, textAlign: "right" }}>{l.amount}</td>
            </tr>
          ))}
          <tr>
            <td style={{ padding: "14px 0", fontWeight: 600, color: DOC_COLOURS.heading }}>{doc.total.label}</td>
            <td style={{ padding: "14px 0", textAlign: "right", ...monoValue, fontSize: 16, fontWeight: 600 }}>{doc.total.amount}</td>
          </tr>
        </tbody>
      </table>
      <div
        style={{
          alignSelf: "flex-start",
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          padding: "8px 12px",
          border: `2px solid ${DOC_COLOURS.stamp}`,
          color: DOC_COLOURS.stamp,
          font: `600 12px ${sans}`,
          letterSpacing: "0.1em",
          textTransform: "uppercase",
          borderRadius: 2,
        }}
      >
        <SMIcon name="verified" size={18} />
        {doc.stamp}
      </div>
      <p style={{ margin: 0, fontSize: 12, lineHeight: 1.6, color: DOC_COLOURS.muted }}>{doc.note}</p>
    </article>
  );
}
