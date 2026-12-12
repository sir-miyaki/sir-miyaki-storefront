// The Kgosi marketing site: vision, values, plans, refund policy, demo stores.
import { test, expect, DEMO } from "./helpers";

test("home page tells Kgosi's vision and values and links the demo stores", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page.getByText("A small brand should look as serious online as any big retailer")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Kgosi means chief/ })).toBeVisible();
  await expect(page.locator(`a[href="/${DEMO}"]`).first()).toBeVisible();
  await expect(page.getByText(/Sir Miyaki/i)).toHaveCount(0);
});

test("pricing shows the three plans and the free trial", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page.getByRole("heading", { level: 1, name: "One price. No cut." })).toBeVisible();
  for (const price of ["R575", "R1,035", "R1,725"]) {
    await expect(page.getByText(price).first()).toBeVisible();
  }
  await expect(page.getByText(/14[- ]day/).first()).toBeVisible();
});

test("refund policy gives 30 days", async ({ page }) => {
  const res = await page.goto("/refunds");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "Refund policy" })).toBeVisible();
  await expect(page.getByText(/30 days/).first()).toBeVisible();
});

test("old single-shop pages go to the streetwear demo store", async ({ page }) => {
  await page.goto("/shop");
  await expect(page).toHaveURL(new RegExp(`/${DEMO}$`));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("unknown pages return 404", async ({ page }) => {
  const res = await page.goto("/this-page-does-not-exist/at-all");
  expect(res?.status()).toBe(404);
});
