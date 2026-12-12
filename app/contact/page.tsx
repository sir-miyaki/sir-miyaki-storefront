// Sir Miyaki — Contact, route /contact (spec 0022). Verbatim port of
// ContactPage from designs/components/content.jsx: a masthead, the studio
// contact details (email/phone/hours/studio), and the message form (the
// ContactForm client component). Server component shell; details + copy
// verbatim; mobile-first (details over form at base, 2-up at 720px).
import type { Metadata } from "next";
import { Kicker, SMIcon } from "@/components/ui";
import { PageHead } from "@/app/_components/PageHead";
import { ContactForm } from "./ContactForm";
import { brandTitle, getBrand } from "@/lib/brand";

export const metadata: Metadata = {
  title: brandTitle("Contact"),
  description:
    "Questions on sizing, orders or wholesale — we read every message and reply within one working day.",
};

const DETAILS: [string, string, string][] = [
  ["mail", "Email", getBrand().email],
  ["call", "Phone", "+27 11 000 0000"],
  ["schedule", "Hours", "Mon–Fri · 09:00–17:00 SAST"],
  ["location_on", "Studio", "12 Fox Street, Maboneng, Johannesburg"],
];

export default function ContactPage() {
  return (
    <main>
      <PageHead
        kicker="Contact"
        title="Say hello"
        sub="Questions on sizing, orders or wholesale — we read every message and reply within one working day."
      />
      <section style={{ padding: "32px var(--gutter) 80px", maxWidth: 1100, margin: "0 auto" }}>
        <div className="sm-contact-grid">
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            {DETAILS.map(([ic, k, v]) => (
              <div key={k} style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                <SMIcon name={ic} size={20} color="var(--primary)" />
                <div>
                  <Kicker style={{ fontSize: 10, display: "block", marginBottom: 4 }}>{k}</Kicker>
                  <span
                    style={{
                      fontFamily: "var(--font-sans)",
                      fontSize: 14,
                      color: "var(--fg-heading)",
                    }}
                  >
                    {v}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <div>
            <ContactForm />
          </div>
        </div>
      </section>

      {/* Mobile-first: details over form at base, two columns from 720px. */}
      <style>{`
        .sm-contact-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 40px;
        }
        @media (min-width: 720px) {
          .sm-contact-grid {
            grid-template-columns: 1fr 1fr;
            gap: 48px;
          }
        }
      `}</style>
    </main>
  );
}
