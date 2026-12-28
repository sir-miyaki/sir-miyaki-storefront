import { test as base, expect, type Page } from "@playwright/test";

/**
 * Every test gets a page that closes the cookie banner (keeping only essential
 * cookies) whenever it appears. The banner opens after hydration and sits over
 * the bottom of the page, so a one-off check right after `goto` would miss it
 * and later clicks would land on the banner instead.
 */
export const test = base.extend({
  page: async ({ page }, use) => {
    // Each test is a different visitor. The e2e server takes the address from
    // x-real-ip, as it does behind Traefik, so sign-up limits count per test
    // instead of tripping when the whole suite signs up from one machine.
    const ip = `10.${rand255()}.${rand255()}.${rand255()}`;
    await page.setExtraHTTPHeaders({ "x-real-ip": ip });
    trackRequests(page);
    await page.addLocatorHandler(page.getByRole("button", { name: "Reject all" }), async (button) => {
      await button.click();
    });
    // Wait after every page load until React has taken over the page
    // (<html data-hydrated>, set by HydrationMark). A form sent before then
    // can leave its button stuck on "Saving…".
    const goto = page.goto.bind(page);
    page.goto = async (url, options) => {
      const response = await goto(url, options);
      // Only an HTML page has React to wait for: a plain answer, like the
      // logo's 404 when it's opened as a page, never sets data-hydrated.
      if ((response?.headers()["content-type"] ?? "text/html").includes("text/html")) await waitForHydration(page);
      return response;
    };
    await use(page);
  },
});
export { expect };

/**
 * Wait until React has taken over the current page. The root mark
 * (HydrationMark) says the app and its router are running; page content sits
 * behind a loading boundary that React may take over a moment later, so also
 * wait until every form and button on the page belongs to React.
 */
export async function waitForHydration(page: Page) {
  await page.locator("html[data-hydrated='1']").waitFor({ state: "attached" });
  // Owner pages (AppFrame) carry data-page-ready-mark from the server; their
  // own boundary sets <html data-page-ready> to the path once it has
  // hydrated (PageReadyMark). Wait for that too, for this path.
  await page.waitForFunction(
    () => !document.querySelector("[data-page-ready-mark]") || document.documentElement.dataset.pageReady === location.pathname,
  );
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll("form, button")).every((el) =>
      Object.keys(el).some((key) => key.startsWith("__reactFiber$")),
    ),
  );
  await waitForQuiet(page);
}

/** Requests to this site that have started and not finished, per page. */
const inFlight = new WeakMap<Page, Set<object>>();

function trackRequests(page: Page) {
  const open = new Set<object>();
  inFlight.set(page, open);
  const done = (request: object) => open.delete(request);
  page.on("request", (request) => {
    // Only this site's own requests: outside hosts (fonts, photos) may never
    // answer in CI, and a link that redirects elsewhere can stay pending.
    if (sameOrigin(page, request.url())) open.add(request);
  });
  page.on("requestfinished", done);
  page.on("requestfailed", done);
}

function sameOrigin(page: Page, url: string): boolean {
  try {
    return new URL(url).origin === new URL(page.url()).origin;
  } catch {
    return false;
  }
}

/**
 * Forms sent within a few hundred milliseconds of the page loading could stay
 * on "Saving…" in CI even though the server had answered. Wait until the
 * page's own requests (link prefetches) have been quiet for 300 ms, for at
 * most 5 seconds. Unlike Playwright's "networkidle" this never fails a test:
 * a request that stays pending only costs the 5 seconds.
 */
async function waitForQuiet(page: Page, quietMs = 300, maxMs = 5_000) {
  const open = inFlight.get(page);
  if (!open) return;
  const deadline = Date.now() + maxMs;
  let quietSince = Date.now();
  while (Date.now() < deadline) {
    if (open.size > 0) quietSince = Date.now();
    else if (Date.now() - quietSince >= quietMs) return;
    await page.waitForTimeout(50);
  }
}

function rand255() {
  return Math.floor(Math.random() * 254) + 1;
}

/**
 * Waits until the browser has finished loading the page at an address matching
 * `match` as a whole new page. A dashboard form first moves to its next address in
 * place, then reloads that address in full (so the page can never stay stuck),
 * so waiting for the address alone can return before that reload, and the
 * reload then cuts off the test's next step. Start this before the click.
 */
export function wholePageLoad(page: Page, match: (url: URL) => boolean) {
  return page.waitForEvent("load", { predicate: (p) => match(new URL(p.url())), timeout: 30_000 });
}

/** The streetwear demo store, seeded by the kgosi_demo_stores migration. */
export const DEMO = "kgosi-demo-streetwear";

/** PayFast's payment page. The tests never reach it: requests are answered here. */
export const PAYFAST_PROCESS = "https://sandbox.payfast.co.za/eng/process";

/** Answer anything sent to PayFast with a stub page and record the form fields. */
export async function stubPayfast(page: Page): Promise<Array<URLSearchParams>> {
  const posts: URLSearchParams[] = [];
  await page.route("https://sandbox.payfast.co.za/**", async (route) => {
    posts.push(new URLSearchParams(route.request().postData() ?? ""));
    await route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>PayFast stub</title><h1>PayFast stub</h1>" });
  });
  await page.route("https://www.payfast.co.za/**", (route) => route.abort());
  return posts;
}

/**
 * Open a product and add `qty` of it to the cart. A product sold in sizes
 * keeps its add button disabled ("Select a size") until a size is picked:
 * pass `size`, or the first size still in stock is picked. Adding opens the
 * cart drawer, which must then hold the product.
 */
export async function addToCart(page: Page, store: string, product: string, qty = 1, size?: string) {
  await page.goto(`/${store}/p/${product}`);
  const name = ((await page.getByRole("heading", { level: 1 }).textContent()) ?? "").trim();
  expect(name).not.toBe("");
  const pickSize = page.getByRole("button", { name: "Select a size", exact: true });
  if (size !== undefined || (await pickSize.isVisible())) {
    await expect(pickSize).toBeDisabled();
    // The size buttons sit in the size selector, under its "Select size" label.
    const sizes = page.getByText("Select size", { exact: true }).locator("xpath=../..").getByRole("button");
    const choice = size !== undefined ? sizes.filter({ hasText: new RegExp(`^${escapeRegExp(size)}$`) }) : sizes.and(page.locator(":enabled")).first();
    await choice.click();
  }
  for (let i = 1; i < qty; i++) await page.getByRole("button", { name: "Increase quantity" }).click();
  const add = page.getByRole("button", { name: "Add to bag", exact: true });
  await expect(add).toBeEnabled();
  await add.click();
  const drawer = page.getByRole("dialog", { name: "Your bag" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("button", { name: new RegExp(`^Remove ${escapeRegExp(name)}(, size |$)`) })).toBeVisible();
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A unique address so accounts never clash between runs. */
export function uniqueEmail(tag: string) {
  return `e2e-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

/** A unique store address (3 to 40 lower-case letters, digits, hyphens). */
export function uniqueSlug(tag: string) {
  return `e2e-${tag}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Create a Kgosi account and wait until it has moved on. With no `next` this
 * is the owner sign-up's step 2 (/signup/details, design FA-details), ticking
 * the terms box, and it ends on the card step (/signup/card). With a `next`
 * (such as /crm) it is the account form alone, ending on `next`.
 */
export async function signUp(page: Page, opts: { name: string; email: string; password: string; next?: string; plan?: string }) {
  if (opts.next) await page.goto(`/signup?next=${encodeURIComponent(opts.next)}`);
  else await page.goto(`/signup/details?plan=${opts.plan ?? "starter"}`);
  await page.getByLabel("Your name", { exact: true }).fill(opts.name);
  await page.getByLabel("Email", { exact: true }).fill(opts.email);
  await page.getByLabel("Password", { exact: true }).fill(opts.password);
  if (!opts.next) {
    // Tick the box as a person does: on its words, not the hidden box itself.
    await page.getByText("Read them before you tick this box.").click();
    await expect(page.getByRole("checkbox", { name: /I agree to the Kgosi terms and privacy policy/ })).toBeChecked();
  }
  const create = page.getByRole("button", { name: opts.next ? "Create account" : "Continue to card" });
  await expect(create).toBeEnabled();
  await create.click();
  const target = opts.next ? opts.next.split("?")[0] : "/signup/card";
  await page.waitForURL((url) => url.pathname === target);
  await waitForHydration(page);
}

/** Sign in on /signin. Returns false when the form shows an error instead. */
export async function signIn(page: Page, opts: { email: string; password: string; next: string }): Promise<boolean> {
  await page.goto(`/signin?next=${encodeURIComponent(opts.next)}`);
  await page.getByLabel("Email", { exact: true }).fill(opts.email);
  await page.getByLabel("Password", { exact: true }).fill(opts.password);
  const button = page.getByRole("button", { name: "Sign in", exact: true });
  await expect(button).toBeEnabled();
  await button.click();
  const moved = page.waitForURL((url) => url.pathname === opts.next, { timeout: 15_000 }).then(() => true, () => false);
  const refused = page.locator("#signin-error").waitFor({ timeout: 15_000 }).then(() => false, () => false);
  const ok = await Promise.race([moved, refused]);
  if (ok) await waitForHydration(page);
  return ok;
}

/**
 * A page that Kgosi refuses to show: the not-found screen and none of the
 * thing asked for. Pages that load data stream behind the loading screen, so
 * Next.js may already have sent a 200 status when it learns the page doesn't
 * exist; the screen and the robots "noindex" tag are what count.
 */
export async function expectNotFound(page: Page, path: string) {
  const res = await page.goto(path);
  expect([200, 404]).toContain(res?.status());
  await expect(page.getByText("This page sold out, or never existed")).toBeVisible();
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
}
