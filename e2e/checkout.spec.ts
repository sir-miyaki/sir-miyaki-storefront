// The main buying journey, and that an order stays private to its buyer.
import { test, expect } from "@playwright/test";
import { addToBag } from "./helpers";

test("a shopper buys a beanie and sees the confirmation; a stranger can't", async ({ page, browser }) => {
  await addToBag(page, "p6", "XS");
  await page.getByRole("button", { name: "Checkout" }).click();
  await expect(page).toHaveURL(/\/checkout/);

  await page.getByLabel("Email", { exact: true }).fill("e2e-shopper@example.com");
  await page.getByLabel("Phone", { exact: true }).fill("+27 82 000 0000");
  await page.getByRole("button", { name: "Continue to shipping" }).click();

  await page.getByLabel("First name", { exact: true }).fill("Test");
  await page.getByLabel("Last name", { exact: true }).fill("Shopper");
  await page.getByLabel("Street address", { exact: true }).fill("12 Fox Street, Maboneng");
  await page.getByLabel("City", { exact: true }).fill("Johannesburg");
  await page.getByLabel("Postal code", { exact: true }).fill("2094");
  await page.getByLabel("Province", { exact: true }).fill("Gauteng");
  await page.getByRole("button", { name: "Continue to payment" }).click();

  // Placeholder card form (no card data is sent; PayFast isn't wired yet).
  await page.getByLabel("Name on card", { exact: true }).fill("Test Shopper");
  await page.getByLabel("Card number", { exact: true }).fill("4000 0000 0000 0002");
  await page.getByLabel("Expiry", { exact: true }).fill("12 / 30");
  await page.getByLabel("CVV", { exact: true }).fill("123");

  const checkoutReq = page.waitForRequest((r) => r.url().endsWith("/api/checkout") && r.method() === "POST");
  await page.getByRole("button", { name: /^Pay R/ }).first().click();
  const sent = (await checkoutReq).postData() ?? "";
  expect(sent).not.toContain("4000");
  expect(sent).not.toContain("cvv");

  await expect(page).toHaveURL(/\/order\/SM-[0-9A-Z]{10}$/);
  await expect(page.getByText("Thank you.")).toBeVisible();
  const orderUrl = page.url();

  // Someone else opening the same link (no cookie from this browser) sees nothing.
  const stranger = await browser.newContext();
  const other = await stranger.newPage();
  await other.goto(orderUrl);
  await expect(other.getByText("Order not found")).toBeVisible();
  await expect(other.getByText("e2e-shopper@example.com")).toHaveCount(0);
  const api = await other.request.get(orderUrl.replace("/order/", "/api/order/"));
  expect(api.status()).toBe(404);
  await stranger.close();
});

test("checkout asks for missing contact details", async ({ page }) => {
  await addToBag(page, "p6", "S");
  await page.getByRole("button", { name: "Checkout" }).click();
  await page.getByRole("button", { name: "Continue to shipping" }).click();
  await expect(page.getByText("Required").first()).toBeVisible();
});
