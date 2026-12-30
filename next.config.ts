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
  // The PDF maker reads its own data files from its folder at run time, so it
  // runs from node_modules rather than from Next's bundle.
  serverExternalPackages: ["pdfkit", "fontkit"],
  // The fonts and the seal the PDF invoices and receipts embed
  // (lib/documents/pdf.ts) are read from disk, so the server bundle must carry
  // them. They live in lib/documents, never public/: a server file that reads
  // public/ makes the build copy part of public/ into the bundle.
  outputFileTracingIncludes: {
    "/dashboard/[slug]/plan/[file]": ["./lib/documents/fonts/*.ttf", "./lib/documents/kgosi-seal.png"],
    // A store order's invoice and receipt: the download, and the order page,
    // whose "Email them again" sends the email with both PDFs straight away.
    "/dashboard/[slug]/orders/[ref]/[file]": ["./lib/documents/fonts/*.ttf", "./lib/documents/kgosi-seal.png"],
    "/dashboard/[slug]/orders/[ref]": ["./lib/documents/fonts/*.ttf", "./lib/documents/kgosi-seal.png"],
    // The shopper's copies (step 10): the download, and ST-receipt, whose
    // "Email me a copy" sends EM-receipt with both PDFs straight away.
    "/[store]/order/[ref]/[file]": ["./lib/documents/fonts/*.ttf", "./lib/documents/kgosi-seal.png"],
    "/[store]/order/[ref]/receipt": ["./lib/documents/fonts/*.ttf", "./lib/documents/kgosi-seal.png"],
    // The Instagram story picture's fonts (lib/dashboard/story.ts).
    "/dashboard/[slug]/share/story": ["./lib/documents/fonts/InstrumentSerif-Regular.ttf", "./lib/documents/fonts/JetBrainsMono-Medium.ttf"],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(isProd) }];
  },
};

export default nextConfig;
