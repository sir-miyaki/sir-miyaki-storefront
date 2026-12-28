// Kgosi — site footer. Ported from designs/components/storefront.jsx,
// re-bound to the BACKEND.md §2 route map (policy slugs under /policy/:slug).
// Verbatim copy. Mobile-first: columns wrap (flex-wrap) and stack on phones.
import Link from "next/link";
import { Kicker } from "../ui/Kicker";
import { getBrand } from "@/lib/brand";
import { KGOSI_LEGAL } from "@/lib/legal";

export interface FooterLink {
  label: string;
  href: string;
}
export interface FooterColumn {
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

/** POPIA · Terms · Privacy: Kgosi's privacy notice and terms (lib/legal). */
const SHOP_LEGAL: FooterLink[] = KGOSI_LEGAL;

export interface FooterProps {
  /** Name set in the display face on the left (the brand's by default). */
  name?: string;
  columns?: FooterColumn[];
  /** Small print on the bottom row. */
  copyright?: string;
  legal?: FooterLink[];
}

/** A link that leaves the site, or a mail or phone link, is a plain anchor. */
function isPlain(href: string): boolean {
  return /^(https?:|mailto:|tel:)/.test(href);
}

// prefetch off: a long link list in view would each fetch and parse its page's
// router data on the phone's main thread after load (fix/pdp-blocking-time).
function FooterAnchor({ href, style, children }: { href: string; style: React.CSSProperties; children: React.ReactNode }) {
  if (isPlain(href)) {
    const external = href.startsWith("http");
    return (
      <a href={href} style={style} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} prefetch={false} style={style}>
      {children}
    </Link>
  );
}

export function Footer({ name, columns = COLUMNS, copyright, legal = SHOP_LEGAL }: FooterProps = {}) {
  const brand = getBrand();
  const title = name ?? brand.name;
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
          {title}
        </div>
        {columns.map((col) => (
          <div key={col.heading} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <Kicker style={{ marginBottom: 4 }}>{col.heading}</Kicker>
            {col.items.map((item) => (
              <FooterAnchor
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
              </FooterAnchor>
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
        <Kicker style={{ fontSize: 10 }}>{copyright ?? `© 2026 ${title} · Johannesburg`}</Kicker>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          {legal.map((item) => (
            <FooterAnchor key={item.label} href={item.href} style={legalLink}>
              <Kicker style={{ fontSize: 10 }}>{item.label}</Kicker>
            </FooterAnchor>
          ))}
        </div>
      </div>
    </footer>
  );
}

export default Footer;
