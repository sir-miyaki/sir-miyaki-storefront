/**
 * Kgosi routing: middleware.ts sends the old single-store pages to the
 * streetwear demo store, closes the old store APIs (410) and tags every other
 * request with x-kgosi-path. Plus the pure route helpers (lib/routes.ts) and
 * safeNext (lib/platform.ts), which keeps sign-in links on this site.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest, type NextResponse } from "next/server";

// lib/platform reads the session through Better Auth and next/headers; neither
// has a request scope here, and safeNext needs neither.
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: async () => null } } }));

import { middleware, config } from "@/middleware";
import {
  LEGACY_API_PREFIXES,
  LEGACY_LEGAL_PAGES,
  LEGACY_PAGE_PREFIXES,
  RESERVED_SLUGS,
  STREETWEAR_DEMO_SLUG,
  isLegacyApi,
  isLegacyPage,
  slugProblem,
  slugify,
} from "@/lib/routes";
import { safeNext } from "@/lib/platform";

const BASE = "https://staging.kgosi.shop";

// Only /crm addresses answer asynchronously (the CRM gate, __tests__/crm-gate.test.ts).
function run(pathAndQuery: string, init?: ConstructorParameters<typeof NextRequest>[1]) {
  return middleware(new NextRequest(`${BASE}${pathAndQuery}`, init)) as NextResponse;
}

/** NextResponse.next({ request: { headers } }) passes request headers on like this. */
function forwardedPath(res: Response): string | null {
  return res.headers.get("x-middleware-request-x-kgosi-path");
}

describe("middleware: old single-store pages", () => {
  // The redirect goes to the configured public address, not the request's.
  const PUBLIC = "https://public.kgosi.example";
  beforeEach(() => {
    vi.stubEnv("BETTER_AUTH_URL", PUBLIC);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const pages = [
    "/shop",
    "/shop/tees",
    "/product/p1",
    "/cart",
    "/checkout",
    "/drops",
    "/journal/j1",
    "/lookbook",
    "/wishlist",
    "/search",
    "/stockists",
    "/size-guide",
    "/account",
    "/order/SM-1",
    "/contact",
    "/policy/returns",
  ];

  for (const page of pages) {
    it(`${page} redirects 308 to the streetwear demo store`, () => {
      const res = run(page);
      expect(res.status).toBe(308);
      expect(res.headers.get("location")).toBe(`${PUBLIC}/${STREETWEAR_DEMO_SLUG}`);
    });
  }

  it("sends the old shop's privacy and terms pages to Kgosi's own", () => {
    expect([...LEGACY_LEGAL_PAGES]).toEqual([
      ["/policy/privacy", "/privacy"],
      ["/policy/terms", "/terms"],
    ]);
    for (const [from, to] of LEGACY_LEGAL_PAGES) {
      const res = run(`${from}?next=https://evil.example`);
      expect(res.status, from).toBe(308);
      expect(res.headers.get("location"), from).toBe(`${PUBLIC}${to}`);
    }
    // Any other old policy page still goes to the demo store.
    expect(run("/policy/shipping").headers.get("location")).toBe(`${PUBLIC}/${STREETWEAR_DEMO_SLUG}`);
  });

  it("drops the query string on the redirect", () => {
    const res = run("/shop?category=drop002&next=https://evil.example");
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe(`${PUBLIC}/kgosi-demo-streetwear`);
  });

  it("ignores the request's own and forwarded host", () => {
    const res = <NextResponse>middleware(
      new NextRequest("http://localhost:3100/shop", {
        headers: { host: "evil.example", "x-forwarded-host": "evil.example", "x-forwarded-proto": "http" },
      }),
    );
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe(`${PUBLIC}/kgosi-demo-streetwear`);
  });

  it("covers every legacy page prefix", () => {
    for (const prefix of LEGACY_PAGE_PREFIXES) {
      expect(run(prefix).status, prefix).toBe(308);
    }
  });

  it("only matches whole path segments", () => {
    expect(forwardedPath(run("/shopping-bags"))).toBe("/shopping-bags");
    expect(forwardedPath(run("/cartwheel-co"))).toBe("/cartwheel-co");
  });
});

describe("middleware: old single-store APIs", () => {
  const apis = ["/api/cart", "/api/checkout", "/api/products", "/api/products/p1", "/api/order/SM-1", "/api/auth/login", "/api/newsletter", "/api/waitlist"];

  for (const api of apis) {
    it(`${api} answers 410`, async () => {
      const res = run(api, { method: "POST", body: "{}" });
      expect(res.status).toBe(410);
      expect(await res.json()).toEqual({ error: "This address is no longer in use." });
    });
  }

  it("covers every legacy API prefix", () => {
    for (const prefix of LEGACY_API_PREFIXES) {
      expect(run(prefix).status, prefix).toBe(410);
    }
  });
});

describe("middleware: script nonce", () => {
  it("sends a policy with a fresh nonce and passes it to Next.js on the request", () => {
    const a = run("/");
    const b = run("/pricing");
    const csp = a.headers.get("content-security-policy") ?? "";
    expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/]{22}==' 'strict-dynamic'/);
    expect(csp).toContain("frame-ancestors 'none'");
    // Next.js reads the nonce from the request's policy header.
    expect(a.headers.get("x-middleware-request-content-security-policy")).toBe(csp);
    expect(b.headers.get("content-security-policy")).not.toBe(csp);
  });

  it("leaves redirects and closed APIs without a page policy", () => {
    expect(run("/api/checkout").headers.get("content-security-policy")).toBeNull();
  });
});

describe("middleware: Kgosi pages and APIs pass through", () => {
  const through = [
    "/",
    "/pricing",
    "/about",
    "/refunds",
    "/privacy",
    "/terms",
    "/signin",
    "/signup",
    "/kgosi-demo-bakery",
    "/kgosi-demo-streetwear",
    "/dashboard",
    "/dashboard/new",
    "/api/kauth/sign-in/email",
    "/api/kauth/get-session",
    "/api/payfast/itn",
  ];

  for (const p of through) {
    it(`${p} is not blocked and carries x-kgosi-path`, () => {
      const res = run(p);
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
      expect(forwardedPath(res)).toBe(p);
    });
  }

  it("/api/kauth and /api/payfast are not legacy APIs", () => {
    expect(isLegacyApi("/api/kauth/sign-up/email")).toBe(false);
    expect(isLegacyApi("/api/payfast/itn")).toBe(false);
    // /api/auth was the old customer login; /api/kauth is Kgosi's own.
    expect(isLegacyApi("/api/auth")).toBe(true);
    expect(isLegacyPage("/kgosi-demo-streetwear")).toBe(false);
  });

  it("overwrites a spoofed x-kgosi-path from the browser", () => {
    const res = run("/pricing", { headers: { "x-kgosi-path": "/crm" } });
    expect(forwardedPath(res)).toBe("/pricing");
  });

  it("skips static assets in its matcher", () => {
    const re = new RegExp(`^${config.matcher[1]}$`);
    expect(re.test("/pricing")).toBe(true);
    expect(re.test("/_next/static/chunk.js")).toBe(false);
    expect(re.test("/logo.png")).toBe(false);
  });

  it("always runs on /api, even with a file extension on the end", () => {
    expect(config.matcher[0]).toBe("/api/:path*");
    for (const p of ["/api/cart/x.js", "/api/checkout/x.png", "/api/auth/login.css"]) {
      expect(run(p, { method: "POST" }).status, p).toBe(410);
    }
  });
});

describe("lib/routes: slugs", () => {
  it("accepts plain store addresses", () => {
    for (const ok of ["abc", "kgosi-demo-bakery", "mpho-candles", "a1b", "x".repeat(40)]) {
      expect(slugProblem(ok), ok).toBeNull();
    }
  });

  it("rejects bad shapes", () => {
    for (const bad of ["", "ab", "x".repeat(41), "-abc", "abc-", "a--b", "ABC", "a b", "a_b", "café", "../etc", "a/b"]) {
      expect(slugProblem(bad), bad).toMatch(/3 to 40/);
    }
  });

  it("rejects reserved Kgosi pages", () => {
    for (const reserved of ["pricing", "signin", "signup", "dashboard", "crm", "api", "shop", "admin", "about", "privacy", "terms", "refunds"]) {
      expect(RESERVED_SLUGS.has(reserved), reserved).toBe(true);
      expect(slugProblem(reserved), reserved).toMatch(/taken by a Kgosi page/);
    }
  });

  it("reserves every old single-store page", () => {
    for (const prefix of LEGACY_PAGE_PREFIXES) {
      expect(RESERVED_SLUGS.has(prefix.slice(1)), prefix).toBe(true);
    }
  });

  it("slugify makes a valid address from a name", () => {
    expect(slugify("Mpho's Candles")).toBe("mpho-s-candles");
    expect(slugify("  Café Soweto!! ")).toBe("cafe-soweto");
    expect(slugify("A".repeat(60))).toHaveLength(40);
    expect(slugify("abc " + "d".repeat(36) + " tail")).not.toMatch(/-$/);
    expect(slugify("!!!")).toBe("");
    expect(slugProblem(slugify("Kgosi Demo Bakery"))).toBeNull();
  });
});

describe("lib/platform: safeNext", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/dashboard/new?plan=middle")).toBe("/dashboard/new?plan=middle");
    expect(safeNext("/crm", "/x")).toBe("/crm");
  });

  it("falls back for missing or off-site values", () => {
    for (const bad of [
      null,
      undefined,
      "",
      "dashboard",
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "/ok\r\nSet-Cookie: x=1",
      "/ok\nx",
      "/\t/evil.example",
      "/\u0000/evil.example",
      "/\u007f/evil.example",
      "/" + "a".repeat(2001),
    ]) {
      expect(safeNext(bad as string | null | undefined, "/fallback"), String(bad)).toBe("/fallback");
    }
  });

  it("defaults to /dashboard", () => {
    expect(safeNext(null)).toBe("/dashboard");
  });
});

describe("a store's logo", () => {
  it("keeps its own sandboxing policy, not a page's", () => {
    const res = run("/api/logos/store_1?v=1");
    expect(res.headers.get("content-security-policy")).toBe("default-src 'none'; style-src 'unsafe-inline'; sandbox");
    expect(res.status).toBe(200);
  });

  it("gives an address that only starts like the logos route a page's policy", () => {
    for (const path of ["/api/logosX", "/api/logosX/store_1", "/api/logos"]) {
      const res = run(path);
      expect(res.headers.get("content-security-policy")).not.toBe("default-src 'none'; style-src 'unsafe-inline'; sandbox");
    }
  });
});
