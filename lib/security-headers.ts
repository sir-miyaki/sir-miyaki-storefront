// Kgosi — HTTP security headers sent with every response (wired in
// next.config.ts). They tell browsers to refuse framing (clickjacking), MIME
// sniffing, mixed content and scripts or media from hosts we don't use.
//
// The allow-lists name every outside host the store loads today: product and
// editorial photos (Unsplash, Pexels) and the runway video (Pexels). Every font,
// the icon font included, is served from this site, so styles and fonts allow
// only 'self'. Add a host here before using a new one, or browsers will block it.
//
// Scripts: every page gets a fresh random nonce from middleware.ts, and only
// scripts carrying it run ('strict-dynamic' lets those load the rest of the
// page's own code). Next.js reads the nonce from the request's policy and adds
// it to its own scripts, so no inline script runs without it. The marketing
// pages' speculation rules (JSON that can only prefetch pages, not code) are
// allowed by their exact hash, so only that JSON runs (a test checks the hash
// still matches lib/speculation-rules.ts). The component that writes them is
// also drawn inside loading outlines, where it can't read the nonce.
// Responses middleware doesn't see (files such as
// images, CSS and JS) get the same policy without a nonce, so no inline script
// runs there at all. Styles keep 'unsafe-inline': React writes style
// attributes, which can't carry a nonce, and a style can't run code.
//
// PayFast: its hosted checkout is a form POST to payfast.co.za (sandbox:
// sandbox.payfast.co.za), so both hosts are in form-action. Add frame-src only
// if the onsite (iframe) flow is ever used.
//
// Paystack: the shopper is sent (a redirect, no form) to Paystack's hosted
// checkout at checkout.paystack.com. When the checkout form is sent without
// JavaScript, that redirect ends the form's chain of redirects, which
// form-action also governs, so that one host is listed too. Paystack's popup
// and inline scripts are not used, so script-src and frame-src stay closed.
//
// Store owners add product photos and logos by https address, from any host,
// so img-src allows https: images (images can't run code).

export const IMAGE_HOSTS = ["https://images.unsplash.com", "https://images.pexels.com"];
export const MEDIA_HOSTS = ["https://videos.pexels.com", "https://www.pexels.com"];
export const PAYMENT_FORM_HOSTS = ["https://sandbox.payfast.co.za", "https://www.payfast.co.za", "https://checkout.paystack.com"];

/** sha256 of JSON.stringify(SPECULATION_RULES), the only inline speculation rules allowed. */
export const SPECULATION_RULES_HASH = "'sha256-7NC/vNzYGwSi2fNEgUMnCdHDRPKD8wr0vMmhHmfVko0='";

/** sha256 of CONSENT_PRECHECK (lib/cookie-consent.ts), the cookie banner's
 *  one-line check that runs before the first paint. */
export const CONSENT_PRECHECK_HASH = "'sha256-PWx8uyPnhKpq6WvY8RV1ccY4eh46GNgq6HpHq/vdFgI='";

/** A fresh random nonce for one response (base64 of 16 random bytes). */
export function makeNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

export function contentSecurityPolicy(isProd: boolean, nonce?: string): string {
  const scripts = nonce
    ? ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", SPECULATION_RULES_HASH, CONSENT_PRECHECK_HASH]
    : ["'self'"];
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // 'unsafe-eval' only in dev, where React Refresh needs it.
    "script-src": [...scripts, ...(isProd ? [] : ["'unsafe-eval'"])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", ...IMAGE_HOSTS, "https:"],
    "media-src": ["'self'", "blob:", ...MEDIA_HOSTS, ...IMAGE_HOSTS],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", ...(isProd ? [] : ["ws:"])],
    "frame-src": ["'none'"],
    "frame-ancestors": ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'", ...PAYMENT_FORM_HOSTS],
    "manifest-src": ["'self'"],
    "worker-src": ["'self'", "blob:"],
  };
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${v.join(" ")}`);
  if (isProd) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

/**
 * Headers for every response (next.config.ts). The policy here has no nonce,
 * so it lets no inline script run; middleware.ts replaces it on pages with one
 * that carries that response's nonce.
 */
export function securityHeaders(isProd: boolean): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(isProd) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(self), usb=(), interest-cohort=()",
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "X-DNS-Prefetch-Control", value: "off" },
    // Two years, sub-domains included. Only honoured over HTTPS, which Traefik
    // terminates for every Kgosi host.
    ...(isProd
      ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
      : []),
  ];
}
