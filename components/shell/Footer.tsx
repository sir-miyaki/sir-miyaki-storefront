// Sir Miyaki — site footer. Ported from designs/components/storefront.jsx,
// re-bound to the BACKEND.md §2 route map (policy slugs under /policy/:slug).
// Verbatim copy. Mobile-first: columns wrap (flex-wrap) and stack on phones.
import Link from "next/link";
import { Kicker } from "../ui/Kicker";
import { getBrand } from "@/lib/brand";

interface FooterLink {
  label: string;
  href: string;
}
interface FooterColumn {
  heading: string;
  items: FooterLink[];
}

const COLUMNS: FooterColumn[] = [
  {
    heading: "Shop",
    items: [
      { label: "New drop", href: "/drops" },
      { label: "Shop all", href: "/shop" },
      { label: "Lookbook", href: "/lookbook" },
      { label: "Wishlist", href: "/wishlist" },
    ],
  },
  {
    heading: "Help",
    items: [
      { label: "Shipping & returns", href: "/policy/shipping" },
      { label: "Size guide", href: "/size-guide" },
      { label: "Contact", href: "/contact" },
      { label: "FAQ", href: "/policy/faq" },
    ],
  },
  {
    heading: "Brand",
    items: [
      { label: "About", href: "/about" },
      { label: "Journal", href: "/journal" },
      { label: "Stockists", href: "/stockists" },
      { label: "Account", href: "/account" },
    ],
  },
];

const legalLink = { textDecoration: "none" } as const;

export function Footer() {
  const brand = getBrand();
  return (
    <footer style={{ padding: "48px var(--gutter) 32px", borderTop: "1px solid var(--border-default)" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 32,
          marginBottom: 40,
        }}
      >
        <div style={{ fontFamily: "var(--font-display)", fontSize: 28, color: "var(--fg-heading)" }}>
          {brand.name}
        </div>
        {COLUMNS.map((col) => (
          <div key={col.heading} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <Kicker style={{ marginBottom: 4 }}>{col.heading}</Kicker>
            {col.items.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: 13,
                  color: "var(--fg-body)",
                  textDecoration: "none",
                }}
              >
                {item.label}
              </Link>
            ))}
          </div>
        ))}
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          paddingTop: 24,
          borderTop: "1px solid var(--border-default)",
        }}
      >
        <Kicker style={{ fontSize: 10 }}>© 2026 {brand.name} · Johannesburg</Kicker>
        <div style={{ display: "flex", gap: 16 }}>
          <Link href="/policy/privacy" style={legalLink}>
            <Kicker style={{ fontSize: 10 }}>POPIA</Kicker>
          </Link>
          <Link href="/policy/terms" style={legalLink}>
            <Kicker style={{ fontSize: 10 }}>Terms</Kicker>
          </Link>
          <Link href="/policy/privacy" style={legalLink}>
            <Kicker style={{ fontSize: 10 }}>Privacy</Kicker>
          </Link>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
