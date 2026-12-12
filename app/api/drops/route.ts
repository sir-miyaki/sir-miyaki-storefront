// Sir Miyaki — GET /api/drops (spec 0005).
// Serves the drops calendar in the SM_API.getDrops() shape (BACKEND.md §1 Drop,
// §2). No input — returns the full release calendar. Status (drop phase) is the
// authoritative DB value; the AddToCart phase mapping (teaser/notify/live/
// soldout) lives in lib/drops and is applied by the purchase endpoints, not
// here. Ordering matches the prototype (designs/components/drops.jsx): newest
// chapter first — d003 (upcoming) → d002 (live) → d001 (soldout).

import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/http";

/** Drop row in the BACKEND.md §1 shape returned to the client. */
interface DropRow {
  id: string;
  n: string;
  title: string;
  status: string;
  /** Epoch ms — present only for drops with a countdown target (upcoming). */
  target?: number;
  window: string;
  pieces: string;
  blurb: string;
  image: string;
}

export async function GET() {
  try {
    // Newest chapter first (descending "n"), matching the prototype's calendar.
    const drops = await prisma.drop.findMany({ orderBy: { n: "desc" } });

    const body: DropRow[] = drops.map((d) => {
      const row: DropRow = {
        id: d.id,
        n: d.n,
        title: d.title,
        status: d.status,
        window: d.window,
        pieces: d.pieces,
        blurb: d.blurb,
        image: d.image,
      };
      // §1: target is epoch ms. Only emit it when a countdown instant exists
      // (upcoming drops); live/soldout drops have no target.
      if (d.target) row.target = d.target.getTime();
      return row;
    });

    return ok(body);
  } catch {
    return fail("INTERNAL", "Failed to load drops", 500);
  }
}
