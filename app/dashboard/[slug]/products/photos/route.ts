// POST /dashboard/<slug>/products/photos: a photo chosen on Add product or
// Edit product (FD-form's Choose photos, the "Add more photos" tile; each one
// shows its progress bar while it goes, FD-uploading). Its own route, so only
// this request may carry up to 5 MB, as the Look logo has its own (settings/
// look/logo). The body is the file's bytes.
//
// The store's owner and staff only (anyone else gets 404, as on the pages),
// same-origin only, the body read with a 5 MB cap, and the per-store rate
// limit. Every file is checked by its bytes (lib/dashboard/photo-check).
import { prisma } from "@/lib/db";
import { getViewer } from "@/lib/platform";
import { savePhoto } from "@/lib/dashboard/product-photos";
import { PHOTO_MAX_BYTES } from "@/lib/dashboard/photo-check";
import { BodyTooLargeError, readBody } from "@/lib/http";
import { hit, LIMITS, rateLimitEnabled } from "@/lib/rate-limit";
import { publicUrl, trustedOrigins } from "@/lib/secret";

export const dynamic = "force-dynamic";

const SLUG_RE = /^[a-z0-9-]{1,40}$/;

const answer = (status: number, body: { error: string } | { url: string }) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

function sameOrigin(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = req.headers.get("origin");
  return origin !== null && trustedOrigins(publicUrl()).includes(origin);
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!sameOrigin(req)) return answer(403, { error: "origin" });
  if (!SLUG_RE.test(slug)) return answer(404, { error: "not_found" });
  const viewer = await getViewer();
  if (!viewer) return answer(404, { error: "not_found" });
  const store = await prisma.store.findUnique({ where: { slug }, select: { id: true, status: true } });
  if (!store || store.status === "setup") return answer(404, { error: "not_found" });
  const member = await prisma.storeMember.findUnique({ where: { storeId_userId: { storeId: store.id, userId: viewer.id } } });
  if (member?.role !== "owner" && member?.role !== "staff") return answer(404, { error: "not_found" });

  if (rateLimitEnabled() && !hit(`photo-upload:${store.id}`, LIMITS.photoUpload).ok) return answer(429, { error: "photo" });
  let bytes: Uint8Array;
  try {
    bytes = await readBody(req, PHOTO_MAX_BYTES - 1);
  } catch (e) {
    return answer(e instanceof BodyTooLargeError ? 413 : 400, { error: "photo" });
  }
  const res = await savePhoto(store.id, bytes);
  if (!res.ok) return answer(400, { error: "photo" });
  return answer(200, { url: res.url });
}
