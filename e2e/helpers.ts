import { expect, type Page } from "@playwright/test";

/** Close the cookie banner (keeps only essential cookies) if it shows. */
export async function dismissCookies(page: Page) {
  const reject = page.getByRole("button", { name: "Reject all" });
  if (await reject.isVisible().catch(() => false)) await reject.click();
}

/** Open a product page and add one of `size` to the bag. */
export async function addToBag(page: Page, productId: string, size: string) {
  await page.goto(`/product/${productId}`);
  await dismissCookies(page);
  await page.getByRole("button", { name: new RegExp(`^${size}\\b`) }).first().click();
  const add = page.getByRole("button", { name: "Add to bag" });
  await expect(add).toBeEnabled();
  await add.click();
}

/** A unique address so accounts never clash between runs. */
export function uniqueEmail(tag: string) {
  return `e2e-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}
