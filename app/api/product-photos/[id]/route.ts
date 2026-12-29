// GET /api/product-photos/<id>: a product photo uploaded on Add product or
// Edit product (FD-uploading, FD-edit), for <img> only. The bytes were checked
// when they were kept (lib/dashboard/photo-check.ts); here they go out as
// their own type with no sniffing, the way logos are served (app/api/logos).
// A request that says it isn't for an image is refused, as is a photo of a
// store whose pages don't show, except to that store's signed-in owner and
// staff, who still see their own photos while it is hidden or on hold.
import { getViewer } from "@/lib/platform";
import { isPhotoTeam, readPhoto } from "@/lib/dashboard/product-photos";
import { PHOTO_TYPES } from "@/lib/dashboard/photo-check";

export const dynamic = "force-dynamic";

const ID_RE = /^[a-z0-9]{1,40}$/;

const notFound = () =>
  new Response("Not found", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", Vary: "Sec-Fetch-Dest" },
  });

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ID_RE.test(id)) return notFound();
  const dest = req.headers.get("sec-fetch-dest");
  if (dest && dest !== "image") return notFound();
  const photo = await readPhoto(id);
  if (!photo || !(PHOTO_TYPES as readonly string[]).includes(photo.mime)) return notFound();
  const teamOnly = !photo.open;
  if (teamOnly && !(await isPhotoTeam(photo.storeId, (await getViewer())?.id))) return notFound();
  return new Response(new Uint8Array(photo.bytes), {
    status: 200,
    headers: {
      "Content-Type": photo.mime,
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
      "Cross-Origin-Resource-Policy": "same-origin",
      // A photo never changes: a new photo is a new id. One shown only to the
      // store's team while it is hidden is never kept in a shared cache.
      "Cache-Control": teamOnly ? "private, no-store" : "public, max-age=31536000, immutable",
      Vary: "Sec-Fetch-Dest",
    },
  });
}
