import type { MetadataRoute } from "next";
import { isStaging } from "@/lib/env";

// Read APP_ENV per request, so the same image can run production or staging.
export const dynamic = "force-dynamic";

/** Staging asks every crawler to stay out; production allows them. */
export default function robots(): MetadataRoute.Robots {
  return isStaging()
    ? { rules: { userAgent: "*", disallow: "/" } }
    : { rules: { userAgent: "*", allow: "/" } };
}
