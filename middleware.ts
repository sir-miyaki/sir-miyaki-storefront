import { NextResponse, type NextRequest } from "next/server";
import { isLegacyApi, isLegacyPage, LEGACY_LEGAL_PAGES, STREETWEAR_DEMO_SLUG } from "@/lib/routes";
import { publicUrl } from "@/lib/secret";

// 1. Tells the root layout which path it is rendering (x-kgosi-path).
// 2. Sends the old shop's privacy and terms addresses to Kgosi's own pages,
//    and the other old single-store pages to the streetwear demo store.
// 3. Closes the old single-store APIs, which confirmed orders without payment.
export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;

  if (isLegacyApi(path)) {
    return NextResponse.json({ error: "This address is no longer in use." }, { status: 410 });
  }
  const legal = LEGACY_LEGAL_PAGES.get(path);
  if (legal) {
    return NextResponse.redirect(new URL(legal, publicUrl()), 308);
  }
  if (isLegacyPage(path)) {
    // Built from the configured public address, never from the request: behind
    // Traefik the request's own address is localhost, and a header-built one
    // could be forged. (Next's middleware runtime rejects a relative Location.)
    return NextResponse.redirect(new URL(`/${STREETWEAR_DEMO_SLUG}`, publicUrl()), 308);
  }

  const headers = new Headers(request.headers);
  headers.set("x-kgosi-path", path);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Every /api address runs through here, even ones ending in .js or .png,
  // so the closed old APIs can't be reached by adding a file extension.
  matcher: ["/api/:path*", "/((?!_next/static|_next/image|favicon.ico|robots.txt|.*\\.(?:png|jpg|jpeg|svg|webp|ico|css|js|txt)$).*)"],
};
