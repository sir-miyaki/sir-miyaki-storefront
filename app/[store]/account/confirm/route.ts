// EM-shop-confirm's link (approved 29 Dec): confirms the account, signs this
// browser in and shows GR-signup-done. A link that is used up, past its 24
// hours or from another store has no drawn screen, so it goes to GR-signin.
import { NextResponse, type NextRequest } from "next/server";
import { confirmShopper } from "@/lib/shop/shopper-auth";
import { signinPath, welcomePath } from "@/lib/shop/shopper-paths";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ store: string }> }) {
  const { store } = await params;
  const slug = /^[a-z0-9-]{1,64}$/.test(store) ? store : null;
  if (!slug) return new NextResponse(null, { status: 404 });
  const res = await confirmShopper(slug, req.nextUrl.searchParams.get("token"));
  const to = new URL(res.ok ? welcomePath(slug) : signinPath(slug), req.nextUrl);
  const out = NextResponse.redirect(to, 303);
  out.headers.set("Cache-Control", "no-store");
  out.headers.set("Referrer-Policy", "no-referrer");
  return out;
}
