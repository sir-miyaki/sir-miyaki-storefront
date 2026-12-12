import { test as base, expect, type Page } from "@playwright/test";

/**
 * Every test gets a page that closes the cookie banner (keeping only essential
 * cookies) whenever it appears. The banner opens after hydration and sits over
 * the bottom of the page, so a one-off check right after `goto` would miss it
 * and later clicks would land on the banner instead.
 */
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addLocatorHandler(page.getByRole("button", { name: "Reject all" }), async (button) => {
      await button.click();
    });
    await use(page);
  },
});
export { expect };

/** Open a product page and add one of `size` to the bag. */
export async function addToBag(page: Page, productId: string, size: string) {
  await page.goto(`/product/${productId}`);
  await page.getByRole("button", { name: new RegExp(`^${size}\\b`) }).first().click();
  const add = page.getByRole("button", { name: "Add to bag" });
  await expect(add).toBeEnabled();
  await add.click();
}

/** A unique address so accounts never clash between runs. */
export function uniqueEmail(tag: string) {
  return `e2e-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}
