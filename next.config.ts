import type { NextConfig } from "next";
import { securityHeaders } from "./lib/security-headers";

const isProd = process.env.NODE_ENV === "production";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Self-contained server bundle (.next/standalone) for the production Docker
  // image. `next dev` and `next start` are unaffected.
  output: "standalone",
  // Don't advertise the framework in every response.
  poweredByHeader: false,
  // No gzip from Node. With it on, a server action that redirects (Next
  // streams the next page from itself inside the same response) left browser
  // tests stuck on "Saving…"; the exact cause in Next isn't confirmed. Pages go
  // out uncompressed until compression is set up in Traefik and checked there.
  compress: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(isProd) }];
  },
};

export default nextConfig;
