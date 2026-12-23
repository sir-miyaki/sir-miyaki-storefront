// Kgosi — HTTP security headers sent with every response (wired in
// next.config.ts). They tell browsers to refuse framing (clickjacking), MIME
// sniffing, mixed content and scripts or media from hosts we don't use.
//
// The allow-lists name every outside host the store loads today: product and
// editorial photos (Unsplash, Pexels) and the runway video (Pexels). Every font,
// the icon font included, is served from this site, so styles and fonts allow
// only 'self'. Add a host here before using a new one, or browsers will block it. Next.js needs inline scripts for hydration, so
// script-src keeps 'unsafe-inline' until we add per-request nonces.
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

export function contentSecurityPolicy(isProd: boolean): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // 'unsafe-eval' only in dev, where React Refresh needs it.
    "script-src": ["'self'", "'unsafe-inline'", ...(isProd ? [] : ["'unsafe-eval'"])],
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
