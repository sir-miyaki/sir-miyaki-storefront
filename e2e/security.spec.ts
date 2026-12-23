// What a browser receives: security headers, no framework banner, closed APIs,
// private pages behind sign-in.
import { test, expect, expectNotFound, DEMO } from "./helpers";

test("pages send the security headers", async ({ request }) => {
  for (const path of ["/", `/${DEMO}`]) {
    const res = await request.get(path);
    const h = res.headers();
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["content-security-policy"]).toContain("object-src 'none'");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["strict-transport-security"]).toContain("max-age=");
    expect(h["x-powered-by"]).toBeUndefined();
  }
});

test("pages load with no content-security-policy errors", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && /Content Security Policy/i.test(m.text())) violations.push(m.text());
  });
  for (const path of ["/", "/pricing", `/${DEMO}`, `/${DEMO}/p/grid-beanie`, "/signup"]) {
    await page.goto(path);
    await page.waitForLoadState("load");
  }
  expect(violations).toEqual([]);
});

test("orders can't be read by guessing references", async ({ page }) => {
  for (const ref of ["KG-2222222222", "KG-ABCDEFGHJK", "SM-0000000000", "../../etc"]) {
    await expectNotFound(page, `/${DEMO}/order/${encodeURIComponent(ref)}`);
    await expect(page.getByText(/Delivery address|Waiting for PayFast/)).toHaveCount(0);
  }
});

test("the old single-shop APIs stay closed", async ({ request }) => {
  for (const path of ["/api/checkout", "/api/order/SM-0000000000", "/api/account", "/api/checkout/x.js"]) {
    const res = await request.get(path);
    expect(res.status()).toBe(410);
  }
});

test("the dashboard and CRM need a signed-in account", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/signin\?next=%2Fdashboard/);
  await page.goto("/crm");
  await expect(page).toHaveURL(/\/signin\?next=%2Fcrm/);
});

test("sign-in links can't send people to another site", async ({ page }) => {
  await page.goto("/signin?next=https://evil.example/steal");
  const signUpLink = page.getByRole("link", { name: "Create an account" });
  const href = (await signUpLink.getAttribute("href")) ?? "";
  expect(href.startsWith("/signup")).toBe(true);
  expect(href).not.toContain("evil");
});

test("a wrong password is refused without saying whether the email exists", async ({ page }) => {
  await page.goto("/signin?next=/dashboard");
  await page.getByLabel("Email", { exact: true }).fill(`nobody-${Date.now()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("not the password at all");
  const button = page.getByRole("button", { name: "Sign in", exact: true });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.locator("#signin-error")).toBeVisible();
  await expect(page).toHaveURL(/\/signin/);
});

// ZAP flags forms without an anti-forgery token, but every form on the store
// posts to a Next.js server action, which refuses a post whose Origin isn't
// this site. This checks that refusal directly (tests/staging/zap-attack-rules.tsv
// switches ZAP's guess off because of it).
test("a store form posted from another site is refused", async ({ request }) => {
  const html = await (await request.get(`/${DEMO}`)).text();
  const form = /<form\b[^>]*method="POST"[^>]*>([\s\S]*?)<\/form>/i.exec(html)?.[1];
  expect(form, "the store page has a form").toBeTruthy();
  const fields: Record<string, string> = {};
  for (const [, attrs] of form!.matchAll(/<input\b([^>]*)>/g)) {
    const name = /name="([^"]*)"/.exec(attrs)?.[1];
    if (!name) continue;
    const value = /value="([^"]*)"/.exec(attrs)?.[1] ?? "";
    fields[name] = value.replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#x27;/g, "'");
  }
  expect(Object.keys(fields).some((n) => n.startsWith("$ACTION"))).toBe(true);
  fields.email = `forgery-${Date.now()}@example.com`;
  const sameSite = await request.post(`/${DEMO}`, { multipart: fields });
  expect(sameSite.status(), "the same post from this site works").toBe(200);
  const crossSite = await request.post(`/${DEMO}`, {
    multipart: { ...fields, email: `forgery-x-${Date.now()}@example.com` },
    headers: { origin: "https://attacker.example" },
  });
  expect(crossSite.status(), "a post from another site is refused").toBeGreaterThanOrEqual(400);
});

// ZAP's integrity-attribute rule flags anything a page loads from another
// site. Pages load scripts and styles only from this site, so there is
// nothing to sign; this checks that directly (the rule is switched off in
// tests/staging/zap-attack-rules.tsv because of it).
test("pages load scripts and styles only from this site", async ({ request, baseURL }) => {
  const own = new URL(baseURL!).origin;
  for (const path of ["/", "/pricing", `/${DEMO}`, "/signin", "/dashboard", "/crm"]) {
    const html = await (await request.get(path)).text();
    const urls = [
      ...[...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]),
      ...[...html.matchAll(/<link\b[^>]*>/g)]
        .map((m) => m[0])
        .filter((tag) => /rel="(stylesheet|modulepreload)"|as="(script|style)"/.test(tag))
        .map((tag) => /href="([^"]+)"/.exec(tag)?.[1] ?? ""),
    ];
    expect(urls.length, `${path} loads its own code`).toBeGreaterThan(0);
    for (const url of urls) expect(new URL(url, own).origin, `${path}: ${url}`).toBe(own);
  }
});
