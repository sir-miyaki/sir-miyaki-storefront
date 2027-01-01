import { NextResponse, type NextRequest } from "next/server";
import { isLegacyApi, isLegacyPage, LEGACY_LEGAL_PAGES, STREETWEAR_DEMO_SLUG } from "@/lib/routes";
import { publicUrl } from "@/lib/secret";
import { contentSecurityPolicy, makeNonce } from "@/lib/security-headers";
import { SVG_POLICY } from "@/lib/dashboard/logo-check";
import { crmAllowed, isCrmPath, NOT_FOUND_PATH } from "@/lib/crm/gate";

// 1. Tells the root layout which path it is rendering (x-kgosi-path).
// 2. Sends the old shop's privacy and terms addresses to Kgosi's own pages,
//    and the other old single-store pages to the streetwear demo store.
// 3. Closes the old single-store APIs, which confirmed orders without payment.
// 4. Gives a store logo its own sandboxing policy (app/api/logos).
// 5. Gives each page a fresh script nonce and the content security policy
//    that carries it (lib/security-headers.ts). Next.js reads the nonce from
//    the request's policy header and puts it on its own scripts.
// 6. Shows anyone who isn't Kgosi staff the site's own 404 page for every /crm
//    address (lib/crm/gate.ts).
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

  // A store's logo (app/api/logos) keeps its own policy: it loads nothing and
  // is sandboxed, whatever the file holds. A page's policy would loosen it.
  if (path.startsWith("/api/logos/")) {
    const response = NextResponse.next();
    response.headers.set("Content-Security-Policy", SVG_POLICY);
    return response;
  }

  const csp = contentSecurityPolicy(process.env.NODE_ENV === "production", makeNonce());
  const headers = new Headers(request.headers);
  headers.set("x-kgosi-path", path);
  headers.set("content-security-policy", csp);
  if (isCrmPath(path)) return crmGate(request, headers, csp);
  return withPolicy(NextResponse.next({ request: { headers } }), csp);
}

function withPolicy(response: NextResponse, csp: string): NextResponse {
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

// Kgosi staff go on to the CRM; anyone else gets the root not-found page.
async function crmGate(request: NextRequest, headers: Headers, csp: string): Promise<NextResponse> {
  const allowed = await crmAllowed(request.headers, request.cookies.getAll().map((c) => c.name));
  const response = allowed
    ? NextResponse.next({ request: { headers } })
    : NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url), { request: { headers } });
  return withPolicy(response, csp);
}

export const config = {
  // Node, so the CRM gate can check the session row (lib/crm/gate.ts).
  runtime: "nodejs",
  // Every /api address runs through here, even ones ending in .js or .png,
  // so the closed old APIs can't be reached by adding a file extension.
  matcher: ["/api/:path*", "/((?!_next/static|_next/image|favicon.ico|robots.txt|.*\\.(?:png|jpg|jpeg|svg|webp|ico|css|js|txt)$).*)"],
};
