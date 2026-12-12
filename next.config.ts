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
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(isProd) }];
  },
};

export default nextConfig;
