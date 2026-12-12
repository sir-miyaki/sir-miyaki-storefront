// Shopping in a store: browse, cart, checkout and the hand-over to PayFast.
import { test, expect, DEMO, PAYFAST_PROCESS, addToCart, stubPayfast } from "./helpers";

test("a demo store lists its products and a product page shows its price", async ({ page }) => {
  await page.goto(`/${DEMO}`);
  await expect(page.getByRole("heading", { name: "Shop" })).toBeVisible();
  await expect(page.getByText("Grid Beanie").first()).toBeVisible();

  await page.goto(`/${DEMO}/p/grid-beanie`);
  await expect(page.getByRole("heading", { level: 1, name: "Grid Beanie" })).toBeVisible();
  await expect(page.getByText("R390").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Add to cart" })).toBeEnabled();
});

test("the cart adds delivery and keeps quantities", async ({ page }) => {
  await addToCart(page, DEMO, "grid-beanie", 2);
  await page.goto(`/${DEMO}/cart`);
  await expect(page.getByRole("link", { name: "Grid Beanie" })).toBeVisible();
  // 2 x R390 plus R40 delivery.
  await expect(page.getByText("R780").first()).toBeVisible();
  await expect(page.getByText("R820").first()).toBeVisible();
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Your cart is empty.")).toBeVisible();
});

test("checkout sends the shopper to PayFast with the right total and no card details", async ({ page, browser }) => {
  const posts = await stubPayfast(page);
  await addToCart(page, DEMO, "grid-beanie");
  await page.goto(`/${DEMO}/cart`);
  await page.getByRole("link", { name: "Checkout" }).click();
  await expect(page).toHaveURL(new RegExp(`/${DEMO}/checkout$`));

  await page.getByLabel("Your name", { exact: true }).fill("Test Shopper");
  await page.getByLabel("Email", { exact: true }).fill("e2e-shopper@example.com");
  await page.getByLabel("Delivery address", { exact: true }).fill("12 Fox Street, Maboneng, Johannesburg, 2094");
  await page.getByRole("button", { name: "Continue to payment" }).click();

  // The pay page posts its form to PayFast by itself.
  await page.waitForURL(PAYFAST_PROCESS);
  expect(posts).toHaveLength(1);
  const sent = posts[0];
  expect(sent.get("amount")).toBe("430.00");
  const ref = (sent.get("m_payment_id") ?? "").replace(/^o_/, "");
  expect(ref).toMatch(/^KG-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$/);
  for (const key of sent.keys()) expect(key).not.toMatch(/card|cvv|expiry/i);
  expect(sent.get("signature")).toMatch(/^[0-9a-f]{32}$/);

  // The order isn't paid until PayFast confirms it, and a stranger with the
  // reference sees only the items, never the shopper's details.
  const stranger = await browser.newContext();
  const other = await stranger.newPage();
  await other.route("https://sandbox.payfast.co.za/**", (r) => r.abort());
  await other.goto(`/${DEMO}/order/${ref}`);
  await expect(other.getByRole("heading", { name: /Waiting for PayFast/ })).toBeVisible();
  await expect(other.getByText("Grid Beanie").first()).toBeVisible();
  await expect(other.getByText("e2e-shopper@example.com")).toHaveCount(0);
  await expect(other.getByText("12 Fox Street")).toHaveCount(0);
  await stranger.close();
});

test("checkout needs a name, email and address", async ({ page }) => {
  await addToCart(page, DEMO, "grid-beanie");
  await page.goto(`/${DEMO}/checkout`);
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(page).toHaveURL(new RegExp(`/${DEMO}/checkout$`));
  const valid = await page.getByLabel("Your name", { exact: true }).evaluate((el) => (el as HTMLInputElement).validity.valid);
  expect(valid).toBe(false);
});
