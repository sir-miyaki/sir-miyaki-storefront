// What a browser receives: security headers, no framework banner, private APIs.
import { test, expect } from "@playwright/test";

test("pages send the security headers", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["content-security-policy"]).toContain("object-src 'none'");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["strict-transport-security"]).toContain("max-age=");
  expect(h["x-powered-by"]).toBeUndefined();
});

test("the page loads with no content-security-policy errors", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && /Content Security Policy/i.test(m.text())) violations.push(m.text());
  });
  await page.goto("/");
  await page.goto("/shop");
  await page.goto("/product/p1");
  await page.waitForLoadState("networkidle");
  expect(violations).toEqual([]);
});

test("orders can't be read by guessing ids", async ({ request }) => {
  for (const id of ["SM-00001", "SM-12345", "SM-0000000000"]) {
    const res = await request.get(`/api/order/${id}`);
    expect(res.status()).toBe(404);
  }
});

test("account data needs a session", async ({ request }) => {
  const res = await request.get("/api/account");
  expect(res.status()).toBe(401);
});

test("oversized input is rejected", async ({ request }) => {
  const res = await request.post("/api/newsletter", { data: { email: `${"a".repeat(300)}@example.com` } });
  expect(res.status()).toBe(400);
});

test("a request body over 32 KB is refused", async ({ request }) => {
  const res = await request.post("/api/newsletter", {
    headers: { "content-type": "application/json" },
    data: JSON.stringify({ email: "big@example.com", pad: "x".repeat(40 * 1024) }),
  });
  expect(res.status()).toBe(413);
});
