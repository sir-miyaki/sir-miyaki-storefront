import type { MetadataRoute } from "next";
import { isPrivateSite } from "@/lib/env";

// Read APP_ENV and SITE_PRIVATE per request, so one image serves every site.
export const dynamic = "force-dynamic";

/** Staging, and production while locked, ask every crawler to stay out. */
export default function robots(): MetadataRoute.Robots {
  return isPrivateSite()
    ? { rules: { userAgent: "*", disallow: "/" } }
    : { rules: { userAgent: "*", allow: "/" } };
}
