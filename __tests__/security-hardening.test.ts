/**
 * Kgosi security hardening — unit + route tests.
 *
 * Covers the fixes from the security review:
 *  - rate limiting (lib/rate-limit) and the 429 on sign-in;
 *  - order read access (lib/order-access): only the placing browser or the
 *    signed-in owner may read an order;
 *  - the session secret fails closed in production (lib/auth);
 *  - unguessable order ids (lib/order);
 *  - input size limits (lib/schemas);
 *  - HTTP security headers (lib/security-headers).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  hit,
  bucketCount,
  clientIp,
  rateLimitEnabled,
  rateLimited,
  isBlocked,
  failuresBlocked,
  recordFailure,
  resetRateLimits,
  MAX_BUCKETS,
  LIMITS,
} from "@/lib/rate-limit";
import {
  readOrderAccess,
  createOrderAccessToken,
  canReadOrder,
  grantOrderAccess,
  ORDER_ACCESS_COOKIE,
  MAX_ORDERS,
} from "@/lib/order-access";
import { sessionSecret, DEV_AUTH_SECRET, createSessionToken, readSessionToken } from "@/lib/auth";
import { generateOrderId, ORDER_ID_ALPHABET } from "@/lib/order";
import {
  MAX,
  CheckoutSchema,
  CartLineOpSchema,
  CartQtyPatchSchema,
  LoginSchema,
  RegisterSchema,
  NewsletterSchema,
} from "@/lib/schemas";
import { securityHeaders, contentSecurityPolicy, makeNonce, SPECULATION_RULES_HASH, CONSENT_PRECHECK_HASH } from "@/lib/security-headers";
import { SPECULATION_RULES } from "@/lib/speculation-rules";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";

afterEach(() => {
  vi.unstubAllEnvs();
  resetRateLimits();
});

const W = { limit: 3, windowMs: 1000 };

describe("rate limiter", () => {
  it("allows up to the limit, then refuses until the window resets", () => {
    expect(hit("k", W, 0).ok).toBe(true);
    expect(hit("k", W, 10).ok).toBe(true);
    const third = hit("k", W, 20);
    expect(third).toMatchObject({ ok: true, remaining: 0 });
    const fourth = hit("k", W, 30);
    expect(fourth.ok).toBe(false);
    expect(fourth.retryAfter).toBe(1);
    expect(hit("k", W, 1000).ok).toBe(true); // new window
  });

  it("keeps separate windows per key", () => {
    for (let i = 0; i < 3; i++) hit("a", W, 0);
    expect(hit("a", W, 0).ok).toBe(false);
    expect(hit("b", W, 0).ok).toBe(true);
  });

  it("stays bounded in memory under a flood of distinct keys", () => {
    for (let i = 0; i < MAX_BUCKETS + 50; i++) hit(`flood-${i}`, W, 0);
    expect(bucketCount()).toBeLessThanOrEqual(MAX_BUCKETS);
  });

  it("prunes expired windows first when full", () => {
    for (let i = 0; i < MAX_BUCKETS; i++) hit(`old-${i}`, W, 0);
    hit("fresh", W, 5000);
    expect(bucketCount()).toBe(1);
  });

  it("takes the client IP from what Traefik saw, never from client-typed entries", () => {
    expect(clientIp(new Headers({ "x-real-ip": " 5.6.7.8 ", "x-forwarded-for": "6.6.6.6" }))).toBe("5.6.7.8");
    // A client can send its own X-Forwarded-For; Traefik appends the real
    // address last, so a spoofed first entry is ignored.
    expect(clientIp(new Headers({ "x-forwarded-for": "6.6.6.6, 1.2.3.4" }))).toBe("1.2.3.4");
    expect(clientIp(new Headers())).toBe("unknown");
  });

  it("can check a window without counting", () => {
    expect(isBlocked("q", W, 0)).toMatchObject({ ok: true, remaining: 3 });
    for (let i = 0; i < 3; i++) hit("q", W, 0);
    expect(isBlocked("q", W, 10).ok).toBe(false);
    expect(isBlocked("q", W, 10).ok).toBe(false); // looking doesn't add
    expect(isBlocked("q", W, 1000).ok).toBe(true);
  });

  it("counts only recorded failures for failure-based limits", () => {
    vi.stubEnv("RATE_LIMIT", "on");
    for (let i = 0; i < 10; i++) expect(failuresBlocked("f", W, "a@b.co")).toBeNull();
    for (let i = 0; i < 3; i++) recordFailure("f", W, "a@b.co");
    expect(failuresBlocked("f", W, "a@b.co")?.status).toBe(429);
    expect(failuresBlocked("f", W, "other@b.co")).toBeNull();
  });

  it("is on in production, off in tests unless asked, and can be switched off", () => {
    expect(rateLimitEnabled({ NODE_ENV: "production" } as NodeJS.ProcessEnv)).toBe(true);
    expect(rateLimitEnabled({ NODE_ENV: "test" } as NodeJS.ProcessEnv)).toBe(false);
    expect(rateLimitEnabled({ NODE_ENV: "test", RATE_LIMIT: "on" } as NodeJS.ProcessEnv)).toBe(true);
    expect(rateLimitEnabled({ NODE_ENV: "production", RATE_LIMIT: "off" } as NodeJS.ProcessEnv)).toBe(false);
  });

  it("returns a 429 with Retry-After once over the limit", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    const req = new NextRequest("http://test.local/x", { headers: { "x-forwarded-for": "9.9.9.9" } });
    for (let i = 0; i < 3; i++) expect(rateLimited(req, "t", W)).toBeNull();
    const res = rateLimited(req, "t", W);
    expect(res?.status).toBe(429);
    expect(res?.headers.get("Retry-After")).toMatch(/^\d+$/);
    expect((await res!.json()).error.code).toBe("RATE_LIMITED");
  });

  it("does nothing when disabled", () => {
    const req = new NextRequest("http://test.local/x");
    for (let i = 0; i < 10; i++) expect(rateLimited(req, "t", W)).toBeNull();
  });

  const signIn = async (email: string, ip: string) => {
    const { POST } = await import("@/app/api/auth/login/route");
    return POST(
      new NextRequest("http://test.local/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": ip },
        body: JSON.stringify({ email, password: "wrong-password" }),
      }),
    );
  };

  it("limits sign-in attempts from one address", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    for (let i = 0; i < LIMITS.login.limit; i++)
      expect((await signIn(`nobody-${i}@example.com`, "203.0.113.7")).status).toBe(401);
    expect((await signIn("nobody-x@example.com", "203.0.113.7")).status).toBe(429);
    expect((await signIn("nobody-x@example.com", "203.0.113.8")).status).toBe(401);
  });

  it("limits wrong passwords on one account, even from many addresses", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    for (let i = 0; i < LIMITS.loginFailures.limit; i++)
      expect((await signIn("victim@example.com", `198.51.100.${i}`)).status).toBe(401);
    const res = await signIn("victim@example.com", "198.51.100.200");
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toMatch(/^\d+$/);
  });
});

describe("order read access", () => {
  it("round-trips the order ids in a signed token", async () => {
    const token = await createOrderAccessToken(["SM-A", "SM-B", "SM-A"]);
    expect(await readOrderAccess(token)).toEqual(["SM-A", "SM-B"]);
  });

  it("keeps only the newest orders", async () => {
    const ids = Array.from({ length: MAX_ORDERS + 3 }, (_, i) => `SM-${i}`);
    const out = await readOrderAccess(await createOrderAccessToken(ids));
    expect(out).toHaveLength(MAX_ORDERS);
    expect(out.at(-1)).toBe(`SM-${MAX_ORDERS + 2}`);
  });

  it("treats a missing, forged or tampered token as no access", async () => {
    expect(await readOrderAccess(undefined)).toEqual([]);
    expect(await readOrderAccess("garbage")).toEqual([]);
    const token = await createOrderAccessToken(["SM-A"]);
    const [h, , s] = token.split(".");
    const forgedBody = Buffer.from(JSON.stringify({ orders: ["SM-VICTIM"], aud: "kgosi:order-access" })).toString("base64url");
    expect(await readOrderAccess(`${h}.${forgedBody}.${s}`)).toEqual([]);
  });

  it("does not accept a customer session token as order access, or the reverse", async () => {
    const session = await createSessionToken("cust_1");
    expect(await readOrderAccess(session)).toEqual([]);
    expect(await readSessionToken(await createOrderAccessToken(["SM-A"]))).toBeNull();
  });

  it("lets the owner or the placing browser read, and nobody else", async () => {
    const order = { id: "SM-X", customerId: "cust_1" };
    const token = await createOrderAccessToken(["SM-X"]);
    expect(await canReadOrder(order, undefined, "cust_1")).toBe(true);
    expect(await canReadOrder(order, token, null)).toBe(true);
    expect(await canReadOrder(order, undefined, "cust_2")).toBe(false);
    expect(await canReadOrder(order, undefined, null)).toBe(false);
    expect(await canReadOrder({ id: "SM-X", customerId: null }, undefined, "cust_1")).toBe(false);
    expect(await canReadOrder(order, await createOrderAccessToken(["SM-Y"]), null)).toBe(false);
  });

  it("sets an httpOnly cookie scoped to the order API and adds to earlier orders", async () => {
    const res = NextResponse.json({});
    const earlier = await createOrderAccessToken(["SM-1"]);
    await grantOrderAccess(res, earlier, "SM-2");
    const c = res.cookies.get(ORDER_ACCESS_COOKIE)!;
    expect(c.httpOnly).toBe(true);
    expect(c.sameSite).toBe("lax");
    expect(c.path).toBe("/api/order");
    expect(await readOrderAccess(c.value)).toEqual(["SM-1", "SM-2"]);
  });
});

describe("session secret", () => {
  it("refuses to run in production without a real secret", () => {
    expect(() => sessionSecret({ NODE_ENV: "production" } as NodeJS.ProcessEnv)).toThrow(/AUTH_SECRET/);
    expect(() => sessionSecret({ NODE_ENV: "production", AUTH_SECRET: "  " } as NodeJS.ProcessEnv)).toThrow();
    expect(() =>
      sessionSecret({ NODE_ENV: "production", AUTH_SECRET: DEV_AUTH_SECRET } as NodeJS.ProcessEnv),
    ).toThrow();
  });

  it("uses the configured secret in production", () => {
    const key = sessionSecret({ NODE_ENV: "production", AUTH_SECRET: "x".repeat(40) } as NodeJS.ProcessEnv);
    expect(new TextDecoder().decode(key)).toBe("x".repeat(40));
  });

  it("falls back to the dev secret outside production", () => {
    const key = sessionSecret({ NODE_ENV: "development" } as NodeJS.ProcessEnv);
    expect(new TextDecoder().decode(key)).toBe(DEV_AUTH_SECRET);
  });

  it("rejects a session token signed with another key", async () => {
    vi.stubEnv("AUTH_SECRET", "first-secret-value-for-test-1234567890");
    const token = await createSessionToken("cust_1");
    expect(await readSessionToken(token)).toBe("cust_1");
    vi.stubEnv("AUTH_SECRET", "second-secret-value-for-test-0987654321");
    expect(await readSessionToken(token)).toBeNull();
  });

  it("rejects an unsigned (alg none) session token", async () => {
    const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const none = `${enc({ alg: "none", typ: "JWT" })}.${enc({ sub: "cust_1" })}.`;
    expect(await readSessionToken(none)).toBeNull();
  });
});

describe("order ids", () => {
  it("uses 32 distinct characters (uniform base32)", () => {
    expect(new Set(ORDER_ID_ALPHABET).size).toBe(32);
    expect(ORDER_ID_ALPHABET).toHaveLength(32);
  });

  it("are long and random enough that guessing is hopeless", () => {
    const ids = Array.from({ length: 2000 }, generateOrderId);
    for (const id of ids) expect(id).toMatch(/^SM-[0-9A-HJKMNP-TV-Z]{10}$/);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("input size limits", () => {
  const base = {
    contact: { email: "a@b.co", phone: "+27 82 000 0000" },
    ship: { first: "A", last: "B", addr: "1 St", city: "Jhb", code: "2000", province: "Gauteng" },
    delivery: "standard",
    items: [{ id: "p1", size: "M", qty: 1 }],
  };

  it("accepts a normal checkout", () => {
    expect(CheckoutSchema.safeParse(base).success).toBe(true);
  });

  it("rejects oversized fields and baskets", () => {
    const long = (n: number) => "x".repeat(n);
    const bad = [
      { ...base, contact: { ...base.contact, email: `${long(250)}@b.co` } },
      { ...base, contact: { ...base.contact, phone: long(MAX.phone + 1) } },
      { ...base, ship: { ...base.ship, addr: long(MAX.addr + 1) } },
      { ...base, ship: { ...base.ship, first: long(MAX.field + 1) } },
      { ...base, items: Array.from({ length: MAX.lines + 1 }, () => base.items[0]) },
      { ...base, items: [{ id: long(MAX.id + 1), size: "M", qty: 1 }] },
      { ...base, items: [{ id: "p1", size: "M", qty: MAX.qty + 1 }] },
    ];
    for (const b of bad) expect(CheckoutSchema.safeParse(b).success).toBe(false);
  });

  it("caps cart operations", () => {
    expect(CartLineOpSchema.safeParse({ productId: "p1", size: "M", qty: 1 }).success).toBe(true);
    expect(CartLineOpSchema.safeParse({ productId: "x".repeat(MAX.id + 1), size: "M", qty: 1 }).success).toBe(false);
    expect(CartLineOpSchema.safeParse({ productId: "p1", size: "M", qty: MAX.qty + 1 }).success).toBe(false);
    expect(CartQtyPatchSchema.safeParse({ qty: MAX.qty + 1 }).success).toBe(false);
  });

  it("caps passwords, names and emails on sign-in and sign-up", () => {
    const pw = "y".repeat(MAX.password + 1);
    expect(LoginSchema.safeParse({ email: "a@b.co", password: pw }).success).toBe(false);
    expect(RegisterSchema.safeParse({ email: "a@b.co", password: pw, name: "A" }).success).toBe(false);
    expect(NewsletterSchema.safeParse({ email: `${"z".repeat(260)}@b.co` }).success).toBe(false);
  });
});

describe("security headers", () => {
  const get = (isProd: boolean, key: string) => securityHeaders(isProd).find((h) => h.key === key)?.value;

  it("blocks framing, sniffing and sends a strict referrer policy", () => {
    expect(get(true, "X-Frame-Options")).toBe("DENY");
    expect(get(true, "X-Content-Type-Options")).toBe("nosniff");
    expect(get(true, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(get(true, "Permissions-Policy")).toContain("camera=()");
  });

  it("sends HSTS only in production", () => {
    expect(get(true, "Strict-Transport-Security")).toMatch(/max-age=\d{8}/);
    expect(get(false, "Strict-Transport-Security")).toBeUndefined();
  });

  it("has a content security policy that denies framing and plugins", () => {
    const csp = contentSecurityPolicy(true);
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(contentSecurityPolicy(false)).toContain("'unsafe-eval'");
  });

  it("lets no inline script run without the response's nonce, but the two constant ones allowed by hash", () => {
    const scriptSrc = (csp: string) => csp.split("; ").find((d) => d.startsWith("script-src "));
    expect(scriptSrc(contentSecurityPolicy(true))).toBe("script-src 'self'");
    expect(scriptSrc(contentSecurityPolicy(true, "abc123=="))).toBe(
      `script-src 'self' 'nonce-abc123==' 'strict-dynamic' ${SPECULATION_RULES_HASH} ${CONSENT_PRECHECK_HASH}`,
    );
    expect(contentSecurityPolicy(false, "n")).toContain("'unsafe-eval'");
    for (const csp of [contentSecurityPolicy(true), contentSecurityPolicy(true, "n"), contentSecurityPolicy(false, "n")])
      expect(scriptSrc(csp)).not.toContain("'unsafe-inline'");
  });

  it("allows exactly the speculation rules the marketing pages write, by hash", () => {
    const hash = createHash("sha256").update(JSON.stringify(SPECULATION_RULES)).digest("base64");
    expect(SPECULATION_RULES_HASH).toBe(`'sha256-${hash}'`);
  });

  it("makes a fresh, unguessable nonce each time", () => {
    const a = makeNonce();
    const b = makeNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(a).not.toBe(b);
  });

  it("allows the photo and video hosts the store uses", () => {
    const csp = contentSecurityPolicy(true);
    for (const host of ["https://images.unsplash.com", "https://images.pexels.com", "https://videos.pexels.com"])
      expect(csp).toContain(host);
  });

  it("loads styles and fonts only from this site", () => {
    const csp = contentSecurityPolicy(true);
    expect(csp).toContain("style-src 'self' 'unsafe-inline';");
    expect(csp).toContain("font-src 'self' data:;");
    expect(csp).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
  });

  it("is wired into next.config for every path", async () => {
    const cfg = (await import("@/next.config")).default;
    expect(cfg.poweredByHeader).toBe(false);
    const rules = await cfg.headers!();
    expect(rules[0].source).toBe("/:path*");
    expect(rules[0].headers.map((h) => h.key)).toContain("Content-Security-Policy");
  });
});
