// /dashboard/<slug>/share/qr (owner only): the store link's QR code to print,
// as a black-on-white SVG file (Share your store's "Download QR code").
// The page counts the download as sharing when the button is pressed; a
// plain GET changes nothing, so another site can't tick it.
import { requireStoreAccess } from "@/lib/platform";
import { storeUrl } from "@/lib/dashboard/share";
import { qrSvg } from "@/lib/dashboard/qr";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/share`);
  return new Response(qrSvg(storeUrl(store.slug)), {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="${store.slug}-qr-code.svg"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
