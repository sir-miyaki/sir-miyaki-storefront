// What a browser receives: security headers, no framework banner, closed APIs,
// private pages behind sign-in.
import { test, expect, expectNotFound, DEMO } from "./helpers";
import { CONSENT_PRECHECK } from "../lib/cookie-consent";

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
    // Every script on the page carries this response's nonce, except the two
    // constant ones the policy allows by their exact hash: the speculation
    // rules (JSON) and the cookie banner's check before the first paint,
    // which must be on the page exactly once and word for word.
    const html = await res.text();
    const precheck = `<script>${CONSENT_PRECHECK}</script>`;
    expect(html.split(precheck), `${path} has the cookie check once`).toHaveLength(2);
    const scripts = (html.replace(precheck, "").match(/<script\b[^>]*>/g) ?? []).filter(
      (t) => !t.includes('type="speculationrules"'),
    );
    expect(scripts.length).toBeGreaterThan(0);
    for (const tag of scripts) expect(tag, `${path}: ${tag}`).toContain(`nonce="${nonce}"`);
    // Signed out, /crm is the site's own 404 page, with no trace of the CRM.
    if (path === "/crm") {
      expect(res.status()).toBe(404);
      expect(html).not.toContain("Kgosi CRM");
    }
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
  // The CRM answers the plain not-found page to anyone signed out, so it
  // doesn't say it exists. Its loading outline makes Next stream the page, so
  // the status can be 200 or 404; what matters is the not-found page with
  // noindex, no CRM content and no sign-in redirect (expectNotFound).
  await expectNotFound(page, "/crm");
  await expect(page).not.toHaveURL(/\/signin/);
  await expect(page.getByText("Kgosi CRM")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Overview" })).toHaveCount(0);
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

// ZAP flags forms without an anti-forgery token. Kgosi's forms either post to
// a Next.js server action (the store's sign-up box), which refuses a post
// whose Origin isn't this site, or send their details to Better Auth (sign-in
// and sign-up), which refuses other sites too. These two tests check those
// refusals directly (tests/staging/zap-attack-rules.tsv switches ZAP's guess
// off because of them).
test("a store form posted from another site is refused", async ({ request, baseURL }) => {
  const html = await (await request.get(`/${DEMO}`)).text();
  const form = /<form\b[^>]*method="POST"[^>]*>([\s\S]*?)<\/form>/i.exec(html)?.[1];
  expect(form, "the store page has a form").toBeTruthy();
  const fields: Record<string, string> = {};
  for (const [, attrs] of form!.matchAll(/<input\b([^>]*)>/g)) {
    const name = /name="([^"]*)"/.exec(attrs)?.[1];
    if (!name) continue;
    const value = /value="([^"]*)"/.exec(attrs)?.[1] ?? "";
    fields[name] = value.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
  }
  expect(Object.keys(fields).some((n) => n.startsWith("$ACTION"))).toBe(true);
  fields.email = `forgery-${Date.now()}@example.com`;
  // The two posts differ only in their Origin header.
  const sameSite = await request.post(`/${DEMO}`, { multipart: fields, headers: { origin: new URL(baseURL!).origin } });
  expect(sameSite.status(), "the same post from this site works").toBe(200);
  const crossSite = await request.post(`/${DEMO}`, {
    multipart: { ...fields, email: `forgery-x-${Date.now()}@example.com` },
    headers: { origin: "https://attacker.example" },
  });
  // Next.js aborts the action before it runs ("Invalid Server Actions request").
  expect(crossSite.status(), "a post from another site is refused").toBe(500);
});

test("sign-in and sign-up refuse details sent from another site", async ({ request }) => {
  const attacker = { origin: "https://attacker.example", "sec-fetch-site": "cross-site" };
  const signIn = await request.post("/api/kauth/sign-in/email", {
    headers: attacker,
    data: { email: `nobody-${Date.now()}@example.com`, password: "not the password at all" },
  });
  expect(signIn.status()).toBe(403);
  const signUp = await request.post("/api/kauth/sign-up/email", {
    headers: attacker,
    data: { email: `forgery-${Date.now()}@example.com`, password: "a long enough password 1", name: "Forgery" },
  });
  expect(signUp.status()).toBe(403);
});

// ZAP's integrity-attribute rule flags anything a page loads from another
// site. Pages load scripts and styles only from this site, so there is
// nothing to sign; this checks that directly (the rule is switched off in
// tests/staging/zap-attack-rules.tsv because of it).
test("pages load scripts and styles only from this site", async ({ request, baseURL }) => {
  const own = new URL(baseURL!).origin;
  for (const path of ["/", "/pricing", `/${DEMO}`, `/${DEMO}/shop`, "/signin", "/signup"]) {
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
