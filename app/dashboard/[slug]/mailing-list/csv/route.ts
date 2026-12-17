// GET /dashboard/<slug>/mailing-list/csv: the store's mailing list as a CSV
// download. Owner only (requireStoreAccess): anyone else gets a 404, and a
// signed-out visitor is sent to sign in first.
import { requireStoreAccess } from "@/lib/platform";
import { csvFileName, listSubscribers, subscribersCsv } from "@/lib/dashboard/subscribers";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/mailing-list`);
  const rows = await listSubscribers(store.id);
  // The byte order mark lets spreadsheet apps read the file as UTF-8.
  return new Response("﻿" + subscribersCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${csvFileName(store.slug)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
