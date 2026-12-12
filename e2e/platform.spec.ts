// The two sides of running Kgosi: a store owner opening and managing a store,
// and the Kgosi team making and managing stores in the CRM.
import { test, expect, signIn, signUp, uniqueEmail, uniqueSlug } from "./helpers";

const PASSWORD = "e2e owner password 1";

test("an owner starts a free trial, adds a product, sees it in the store and cancels", async ({ page }) => {
  await signUp(page, { name: "E2E Owner", email: uniqueEmail("owner"), password: PASSWORD });

  // Session cookie can't be read by page scripts.
  const cookies = await page.context().cookies();
  const session = cookies.find((c) => /session_token/.test(c.name));
  expect(session?.httpOnly).toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toContain("session_token");

  const slug = uniqueSlug("shop");
  await expect(page.getByRole("heading", { name: "Create your store" })).toBeVisible();
  await page.getByLabel("Store name", { exact: true }).fill("E2E Candle Shop");
  await page.getByLabel("Store address", { exact: true }).fill(slug);
  await expect(page.getByText(/14 days free/)).toBeVisible();
  await page.getByRole("button", { name: "Create store" }).click();

  // Step 2: the card for after the trial, with the terms spelled out first.
  await page.waitForURL(`**/dashboard/${slug}/billing`);
  await expect(page.getByRole("heading", { name: "Add your card" })).toBeVisible();
  await expect(page.getByText("R575").first()).toBeVisible();
  await expect(page.getByText(/Free trial ends/).first()).toBeVisible();

  // Add a product and see it in the shop.
  await page.goto(`/dashboard/${slug}/products/new`);
  await page.getByLabel("Name", { exact: true }).fill("Rooibos Candle");
  await page.getByLabel("Price (rand)", { exact: true }).fill("250");
  await page.getByLabel("Stock", { exact: true }).fill("12");
  await page.getByRole("button", { name: "Add product" }).click();
  await page.waitForURL(`**/dashboard/${slug}/products?saved=1`);
  await page.goto(`/${slug}`);
  await expect(page.getByRole("heading", { level: 1, name: "E2E Candle Shop" })).toBeVisible();
  await expect(page.getByText("Rooibos Candle").first()).toBeVisible();
  await expect(page.getByText("R250").first()).toBeVisible();

  // Cancel during the trial: needs the box ticked, then the store stays open
  // until the trial ends.
  await page.goto(`/dashboard/${slug}/billing`);
  await page.getByRole("link", { name: "Cancel my plan" }).click();
  await page.getByLabel("Yes, cancel my plan").check();
  await page.getByRole("button", { name: "Cancel my plan" }).click();
  await page.waitForURL(`**/dashboard/${slug}/billing?cancelled=1**`);
  await expect(page.getByText(/Your plan is cancelled\. Your store stays open until/)).toBeVisible();

  // Someone else's store and the CRM stay closed to this owner.
  expect((await page.goto("/dashboard/kgosi-demo-streetwear"))?.status()).toBe(404);
  expect((await page.goto("/crm/stores/new"))?.status()).toBe(404);
});

test("the Kgosi admin makes a complimentary store in the CRM", async ({ page }) => {
  // One fixed admin for the whole run: the first project creates and claims
  // it, later ones sign in to it.
  const admin = { name: "E2E Admin", email: "e2e-admin@example.com", password: "e2e admin password 1" };
  const signedIn = await signIn(page, { ...admin, next: "/crm" });
  if (!signedIn) await signUp(page, { ...admin, next: "/crm" });

  const claim = page.getByRole("button", { name: "Make me the Kgosi admin" });
  if (await claim.isVisible()) {
    await claim.click();
  }
  await expect(page.getByRole("heading", { level: 1, name: "Stores" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Kgosi demo: Streetwear" }).first()).toBeVisible();

  const slug = uniqueSlug("crm");
  await page.goto("/crm/stores/new");
  await page.getByLabel("Store name", { exact: true }).fill("E2E CRM Store");
  await page.getByLabel("Address", { exact: true }).fill(slug);
  await page.getByLabel("Owner's email address", { exact: true }).fill(uniqueEmail("crm-owner"));
  await page.getByLabel(/Complimentary/).check();
  await page.getByRole("button", { name: "Create store" }).click();
  await expect(page.getByText(`kgosi.shop/${slug}`)).toBeVisible();
  await page.getByRole("link", { name: "Open the store in the CRM" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "E2E CRM Store" })).toBeVisible();
});
