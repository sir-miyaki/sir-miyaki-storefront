// GET /api/logos/<storeId>: the logo an owner chose on Settings, Look
// (TH-look-logo), for <img> only. The bytes were checked when they were saved
// (lib/dashboard/logo-check.ts); here they go out with headers that stop a
// browser treating them as anything but an image: their own type, no sniffing,
// and for an SVG a policy that loads nothing and sandboxes the file if it is
// ever opened by itself. A request that says it isn't for an image is refused,
// as are an old version (?v) and the logo of a store whose pages don't show.
import { readLogo } from "@/lib/dashboard/look";
import { SVG_POLICY } from "@/lib/dashboard/logo-check";

export const dynamic = "force-dynamic";

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

// The answer differs by Sec-Fetch-Dest, so caches must keep them apart.
const notFound = () =>
  new Response("Not found", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", Vary: "Sec-Fetch-Dest" },
  });

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ID_RE.test(id)) return notFound();
  // Browsers say what a request is for; only an image may have the logo.
  const dest = req.headers.get("sec-fetch-dest");
  if (dest && dest !== "image") return notFound();
  const logo = await readLogo(id);
  if (!logo || (logo.mime !== "image/png" && logo.mime !== "image/svg+xml")) return notFound();
  // Only a store whose pages show has its logo served (not on hold).
  if (!logo.open) return notFound();
  // Cached for a year, so only the current version (?v=) is served: a
  // replaced or removed logo's old address stops working.
  if (new URL(req.url).searchParams.get("v") !== String(logo.updatedAt.getTime())) return notFound();
  const headers: Record<string, string> = {
    "Content-Type": logo.mime,
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": "inline",
    "Cross-Origin-Resource-Policy": "same-origin",
    // The address carries the logo's version (?v=), so a new logo is a new address.
    "Cache-Control": "public, max-age=31536000, immutable",
    Vary: "Sec-Fetch-Dest",
  };
  if (logo.mime === "image/svg+xml") headers["Content-Security-Policy"] = SVG_POLICY;
  return new Response(new Uint8Array(logo.bytes), { status: 200, headers });
}
