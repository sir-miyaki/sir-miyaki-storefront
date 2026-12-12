// Sir Miyaki — Stockists, route /stockists (spec 0022). Verbatim port of
// StockistsPage from designs/components/content.jsx: a masthead + a list of the
// five stockists (city / name / address / note tag), each on a bottom-bordered
// row. Server component; copy verbatim; mobile-first (the row wraps naturally
// via flex-wrap, exactly as the prototype).
import type { Metadata } from "next";
import { Kicker, Tag } from "@/components/ui";
import { PageHead } from "@/app/_components/PageHead";
import { brandTitle, getBrand } from "@/lib/brand";

export const metadata: Metadata = {
  title: brandTitle("Stockists"),
  description: "Stocked in five locations across South Africa, plus the full range online.",
};

const STOCKISTS: { city: string; name: string; addr: string; note: string }[] = [
  { city: "Johannesburg", name: "The Stable — Maboneng", addr: "12 Fox Street", note: "Flagship · full range" },
  { city: "Cape Town", name: "Unknown Union", addr: "Cavendish, Claremont", note: "Selected drops" },
  { city: "Durban", name: "Glasshouse", addr: "Florida Road", note: "Core line" },
  { city: "Pretoria", name: "Cool Runnings", addr: "Brooklyn Mall", note: "Accessories" },
  { city: "Online", name: getBrand().site, addr: "Ships nationwide", note: "Full range + drops" },
];

export default function StockistsPage() {
  return (
    <main>
      <PageHead
        kicker="Find us"
        title="Stockists"
        sub="Stocked in five locations across South Africa, plus the full range online."
      />
      <section style={{ padding: "32px var(--gutter) 80px", maxWidth: 760, margin: "0 auto" }}>
        {STOCKISTS.map((s) => (
          <div
            key={s.name}
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              gap: "16px 24px",
              flexWrap: "wrap",
              padding: "22px 0",
              borderBottom: "1px solid var(--border-default)",
            }}
          >
            <div style={{ flex: "1 1 240px", minWidth: 0 }}>
              <Kicker style={{ display: "block", marginBottom: 8 }}>{s.city}</Kicker>
              <div
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 22,
                  color: "var(--fg-heading)",
                  lineHeight: 1.1,
                  textWrap: "balance",
                }}
              >
                {s.name}
              </div>
              <div
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: 13,
                  color: "var(--fg-body)",
                  marginTop: 4,
                }}
              >
                {s.addr}
              </div>
            </div>
            <div style={{ flexShrink: 0 }}>
              <Tag tone="soft">{s.note}</Tag>
            </div>
          </div>
        ))}
      </section>
    </main>
  );
}
