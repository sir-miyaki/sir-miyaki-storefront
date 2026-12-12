// Browsing: home, shop, search, product page, sold-out handling.
import { test, expect } from "@playwright/test";
import { dismissCookies } from "./helpers";

test("home page loads", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await dismissCookies(page);
  await expect(page.locator("header")).toBeVisible();
});

test("shop lists products and search narrows them", async ({ page }) => {
  await page.goto("/shop");
  await dismissCookies(page);
  await expect(page.getByText("Grid Beanie").first()).toBeVisible();
  await expect(page.getByText("Shadow Cell Hoodie").first()).toBeVisible();

  await page.getByRole("searchbox", { name: "Search products" }).fill("beanie");
  await expect(page.getByText("Grid Beanie").first()).toBeVisible();
  await expect(page.getByText("Shadow Cell Hoodie")).toHaveCount(0);
  await expect(page).toHaveURL(/q=beanie/);
});

test("product page shows price and needs a size before adding", async ({ page }) => {
  await page.goto("/product/p6");
  await dismissCookies(page);
  await expect(page.getByRole("heading", { name: /Grid Beanie/ })).toBeVisible();
  await expect(page.getByText("R390").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Select a size" })).toBeDisabled();
});

test("a sold-out product can't be added", async ({ page }) => {
  await page.goto("/product/p4");
  await dismissCookies(page);
  await expect(page.getByRole("button", { name: "Add to bag" })).toHaveCount(0);
});

test("unknown pages return 404", async ({ page }) => {
  const res = await page.goto("/this-page-does-not-exist");
  expect(res?.status()).toBe(404);
});
