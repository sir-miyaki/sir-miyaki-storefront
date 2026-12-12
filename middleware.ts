import { NextResponse, type NextRequest } from "next/server";
import { isLegacyApi, isLegacyPage, STREETWEAR_DEMO_SLUG } from "@/lib/routes";

// 1. Tells the root layout which path it is rendering (x-kgosi-path).
// 2. Sends the old single-store pages to the streetwear demo store.
// 3. Closes the old single-store APIs, which confirmed orders without payment.
export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;

  if (isLegacyApi(path)) {
    return NextResponse.json({ error: "This address is no longer in use." }, { status: 410 });
  }
  if (isLegacyPage(path)) {
    // A relative address: behind Traefik the server only knows its own
    // container name, so an absolute one would point at localhost.
    return new NextResponse(null, { status: 308, headers: { Location: `/${STREETWEAR_DEMO_SLUG}` } });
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
