// Starts loading the next page before the visitor clicks, so moving around
// the Kgosi site doesn't wait. Uses the browser's speculation rules: Chrome
// and Edge fetch the sign-up and pricing pages straight away, and any other
// Kgosi page or demo store when the visitor's pointer rests on its link.
// Browsers without speculation rules ignore it. Only plain pages that change
// nothing are listed: never sign-out, checkout, payment, the CRM, the
// dashboard.
export const SPECULATION_RULES = {
  prefetch: [
    { source: "list", urls: ["/signup", "/pricing"], eagerness: "immediate" },
    {
      source: "document",
      where: {
        or: [
          { href_matches: "/" },
          { href_matches: "/pricing" },
          { href_matches: "/about" },
          { href_matches: "/refunds" },
          { href_matches: "/signin" },
          { href_matches: "/signup" },
          { href_matches: "/kgosi-demo-:kind" },
        ],
      },
      eagerness: "moderate",
    },
  ],
} as const;

export function Speculation() {
  return (
    <script
      type="speculationrules"
      // JSON only, built here from constants: nothing from a visitor goes in.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(SPECULATION_RULES) }}
    />
  );
}
