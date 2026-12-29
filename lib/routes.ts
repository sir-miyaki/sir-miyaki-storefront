// Which paths belong to what. Pure module: used by middleware (edge) and the
// root layout, so it must not import anything server-only.

/** Pages of the first single-store prototype. They now send visitors to the
 *  streetwear demo store, and keep the old store chrome only for old tests. */
export const LEGACY_PAGE_PREFIXES = [
  "/shop", "/product", "/cart", "/checkout", "/drops", "/journal", "/lookbook",
  "/wishlist", "/search", "/stockists", "/size-guide", "/account", "/order",
  "/contact", "/policy",
] as const;

/** APIs of the single-store prototype. Closed: they took orders with no payment. */
export const LEGACY_API_PREFIXES = [
  "/api/account", "/api/auth", "/api/cart", "/api/checkout", "/api/drops", "/api/journal",
  "/api/newsletter", "/api/order", "/api/products", "/api/waitlist",
] as const;

/** The old shop's legal pages, now Kgosi's own privacy notice and terms. */
export const LEGACY_LEGAL_PAGES: ReadonlyMap<string, string> = new Map([
  ["/policy/privacy", "/privacy"],
  ["/policy/terms", "/terms"],
]);

export const STREETWEAR_DEMO_SLUG = "kgosi-demo-streetwear";

function matches(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(prefix + "/");
}

export function isLegacyPage(path: string): boolean {
  return LEGACY_PAGE_PREFIXES.some((p) => matches(path, p));
}

export function isLegacyApi(path: string): boolean {
  return LEGACY_API_PREFIXES.some((p) => matches(path, p));
}

/** Store addresses that can never be a store slug (they are Kgosi pages). */
export const RESERVED_SLUGS = new Set<string>([
  ...LEGACY_PAGE_PREFIXES.map((p) => p.slice(1)),
  "api", "about", "pricing", "refunds", "terms", "privacy", "signin", "signup", "signout",
  "dashboard", "crm", "admin", "kgosi", "help", "support", "blog", "login", "logout",
  "register", "store", "stores", "new", "www", "mail", "static", "assets", "images",
  "favicon.ico", "robots.txt", "sitemap.xml", "_next", "demo", "demos", "staff", "claim",
  // Paystack notices arrive at /pay/paystack/<store>.
  "pay",
]);

/** A store address: lower-case letters, numbers and hyphens, 3 to 40 characters. */
export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

/** Lower-case letters, numbers and single hyphens, 3 to 40 characters. */
export function slugProblem(slug: string): string | null {
  if (!SLUG_RE.test(slug) || slug.includes("--")) {
    return "Use 3 to 40 lower-case letters, numbers and hyphens, starting and ending with a letter or number.";
  }
  if (RESERVED_SLUGS.has(slug)) return "That address is taken by a Kgosi page. Try another.";
  return null;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

/**
 * True on a store's own pages (kgosi.shop/<slug>/...): the first part of the
 * path is shaped like a store address and is not a Kgosi page. The root layout
 * uses it to give store pages the smaller icon font (STORE_ICON_NAMES).
 */
export function isStorePath(path: string | null | undefined): boolean {
  const first = (path ?? "").split("/")[1] ?? "";
  return SLUG_RE.test(first) && !RESERVED_SLUGS.has(first);
}
