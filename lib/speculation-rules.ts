// The marketing pages' speculation rules (components/marketing/Speculation.tsx):
// Chrome and Edge fetch the sign-up and pricing pages straight away, and any
// other Kgosi page or demo store when the visitor's pointer rests on its link.
// Only plain pages that change nothing are listed: never sign-out, checkout,
// payment, the CRM, the dashboard. Kept here, apart from the component, so
// lib/security-headers.ts can allow exactly this JSON by its hash.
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
