// Sir Miyaki — Size guide, route /size-guide (spec 0022). Verbatim port of
// SizeGuidePage from designs/components/content.jsx: a masthead + a measurements
// table (chest/length/sleeve per size, garment measurements) + a "how to
// measure" note. Server component; copy + figures verbatim; mobile-first (the
// table scrolls horizontally on narrow viewports so columns stay legible).
import type { Metadata } from "next";
import { Kicker } from "@/components/ui";
import { PageHead } from "@/app/_components/PageHead";
import { brandTitle } from "@/lib/brand";

export const metadata: Metadata = {
  title: brandTitle("Size guide"),
  description:
    "Our cuts run boxy with a dropped shoulder. Between sizes? Size down for a cleaner line, up for volume.",
};

const HEADERS = ["Size", "Chest (cm)", "Length (cm)", "Sleeve (cm)"];
const ROWS: string[][] = [
  ["XS", "44", "66", "40"],
  ["S", "47", "68", "42"],
  ["M", "50", "70", "44"],
  ["L", "53", "72", "46"],
  ["XL", "56", "74", "48"],
];

export default function SizeGuidePage() {
  return (
    <main>
      <PageHead
        kicker="Fit"
        title="Size guide"
        sub="Our cuts run boxy with a dropped shoulder. Between sizes? Size down for a cleaner line, up for volume."
      />
      <section style={{ padding: "32px var(--gutter) 80px", maxWidth: 760, margin: "0 auto" }}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 360 }}>
            <thead>
              <tr>
                {HEADERS.map((h, i) => (
                  <th
                    key={h}
                    style={{
                      textAlign: i === 0 ? "left" : "center",
                      padding: "0 0 14px",
                      fontFamily: "var(--font-mono)",
                      fontSize: 10,
                      letterSpacing: "0.1em",
                      textTransform: "uppercase",
                      color: "var(--fg-muted)",
                      borderBottom: "1px solid var(--border-strong)",
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r[0]}>
                  {r.map((c, i) => (
                    <td
                      key={i}
                      style={{
                        textAlign: i === 0 ? "left" : "center",
                        padding: "16px 0",
                        borderBottom: "1px solid var(--border-default)",
                        fontFamily: i === 0 ? "var(--font-display)" : "var(--font-mono)",
                        fontSize: i === 0 ? 18 : 14,
                        color: i === 0 ? "var(--fg-heading)" : "var(--fg-body)",
                      }}
                    >
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div
          style={{
            marginTop: 32,
            padding: "20px 22px",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-md)",
          }}
        >
          <Kicker style={{ display: "block", marginBottom: 10 }}>How to measure</Kicker>
          <p
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 13,
              color: "var(--fg-body)",
              lineHeight: 1.7,
              margin: 0,
            }}
          >
            Lay a garment that fits you flat. Measure chest pit-to-pit, length from the high
            shoulder point, sleeve from the shoulder seam. Compare against the table above —
            measurements are of the garment, not the body.
          </p>
        </div>
      </section>
    </main>
  );
}
