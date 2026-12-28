// POST /dashboard/<slug>/settings/look/logo: Choose logo or Change logo on
// Settings, Look (TH-look-logo, TH-look-logo-error). Its own route, so only
// this request may carry up to 1 MB (server actions keep Next's default
// limit). The body is the file's bytes; X-Logo-Name carries its name.
//
// Owner only (anyone else gets 404, as on the page), same-origin only, the
// declared size checked first and the body read with a 1 MB cap, and the
// per-store rate limit. Every file is checked again (lib/dashboard/logo-check).
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getViewer } from "@/lib/platform";
import { saveLogo } from "@/lib/dashboard/look";
import { LOGO_MAX_BYTES } from "@/lib/dashboard/logo-check";
import { BodyTooLargeError, readBody } from "@/lib/http";
import { hit, LIMITS, rateLimitEnabled } from "@/lib/rate-limit";
import { publicUrl, trustedOrigins } from "@/lib/secret";

export const dynamic = "force-dynamic";

const SLUG_RE = /^[a-z0-9-]{1,40}$/;

const answer = (status: number, error: string | null) =>
  Response.json(error ? { error } : { ok: true }, { status, headers: { "Cache-Control": "no-store" } });

/** The browser says the request came from this site, and its Origin is ours. */
function sameOrigin(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = req.headers.get("origin");
  return origin !== null && trustedOrigins(publicUrl()).includes(origin);
}

function fileName(req: Request): string | null {
  const raw = req.headers.get("x-logo-name");
  if (!raw) return null;
  try {
    return decodeURIComponent(raw).slice(0, 200);
  } catch {
    return null;
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!sameOrigin(req)) return answer(403, "origin");
  if (!SLUG_RE.test(slug)) return answer(404, "not_found");
  const viewer = await getViewer();
  if (!viewer) return answer(404, "not_found");
  const store = await prisma.store.findUnique({ where: { slug }, select: { id: true, status: true } });
  if (!store || store.status === "setup") return answer(404, "not_found");
  const member = await prisma.storeMember.findUnique({ where: { storeId_userId: { storeId: store.id, userId: viewer.id } } });
  if (member?.role !== "owner") return answer(404, "not_found");

  if (rateLimitEnabled() && !hit(`logo-upload:${store.id}`, LIMITS.logoUpload).ok) return answer(429, "logo");
  let bytes: Uint8Array;
  try {
    // Under 1 MB: a file of exactly 1 MB is refused too.
    bytes = await readBody(req, LOGO_MAX_BYTES - 1);
  } catch (e) {
    return answer(e instanceof BodyTooLargeError ? 413 : 400, "logo");
  }
  if (bytes.length === 0) return answer(400, "logo");
  const res = await saveLogo(store.id, { name: fileName(req), bytes });
  if (!res.ok) return answer(400, "logo");
  revalidatePath(`/dashboard/${slug}`, "layout");
  revalidatePath(`/${slug}`, "layout");
  return answer(200, null);
}
