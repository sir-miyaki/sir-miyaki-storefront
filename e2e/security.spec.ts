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

test("scripts run only with each page's own nonce", async ({ request }) => {
  const seen = new Set<string>();
  const paths = ["/", "/pricing", `/${DEMO}`, "/signin", "/dashboard", "/crm"];
  for (const path of paths) {
    const res = await request.get(path);
    // Exactly one policy: a second one would also be enforced and block scripts.
    const policies = res.headersArray().filter((h) => h.name.toLowerCase() === "content-security-policy");
    expect(policies, `${path} sends one policy`).toHaveLength(1);
    const csp = policies[0].value;
    const scriptSrc = csp.split(";").find((d) => d.trim().startsWith("script-src")) ?? "";
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    const nonce = /'nonce-([A-Za-z0-9+/=]+)'/.exec(scriptSrc)?.[1];
    expect(nonce, `${path} has a script nonce`).toBeTruthy();
    seen.add(nonce!);
    // Every script on the page carries this response's nonce, except the
    // speculation rules (JSON), which the policy allows by their exact hash.
    const scripts = ((await res.text()).match(/<script\b[^>]*>/g) ?? []).filter(
      (t) => !t.includes('type="speculationrules"'),
    );
    expect(scripts.length).toBeGreaterThan(0);
    for (const tag of scripts) expect(tag, `${path}: ${tag}`).toContain(`nonce="${nonce}"`);
  }
  // A fresh nonce for every response.
  expect(seen.size).toBe(paths.length);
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
