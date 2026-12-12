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
  // No gzip from Node. When a server action redirects, Next fetches the next
  // page from itself and passes that response on with its gzip label but an
  // already unpacked body, so the browser can't read it and the form hangs on
  // "Saving…". Traefik can compress in front of the app instead.
  compress: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(isProd) }];
  },
};

export default nextConfig;
