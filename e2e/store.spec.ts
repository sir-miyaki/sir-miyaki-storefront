// Shopping in a store: browse, cart, checkout and the hand-over to PayFast.
import { test, expect, DEMO, PAYFAST_PROCESS, addToCart, stubPayfast } from "./helpers";

test("a demo store lists its products and a product page shows its price", async ({ page }) => {
  await page.goto(`/${DEMO}`);
  // The store home's product grid.
  await expect(page.getByRole("heading", { level: 2, name: "The collection" })).toBeVisible();
  await expect(page.getByText("Grid Beanie").first()).toBeVisible();

  await page.goto(`/${DEMO}/p/grid-beanie`);
  await expect(page.getByRole("heading", { level: 1, name: "Grid Beanie" })).toBeVisible();
  await expect(page.getByText("R390").first()).toBeVisible();
  // Sold without sizes, so it can go in the bag straight away.
  await expect(page.getByRole("button", { name: "Add to bag", exact: true })).toBeEnabled();

  // A product sold in sizes can't be added until a size is picked.
  await page.goto(`/${DEMO}/p/meridian-tee`);
  await expect(page.getByRole("button", { name: "Select a size", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "M", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add to bag", exact: true })).toBeEnabled();
});

test("a product, order or payment page that doesn't exist returns 404 with the not-found page", async ({ request }) => {
  for (const path of [`/${DEMO}/p/no-such-product`, `/${DEMO}/order/KG-ZZZZZZZZZZ`, `/${DEMO}/pay/KG-ZZZZZZZZZZ`, `/${DEMO}/order/nonsense`]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(404);
    expect(await res.text(), path).toContain("This page sold out, or never existed");
  }
  // A real product still opens.
  expect((await request.get(`/${DEMO}/p/grid-beanie`)).status()).toBe(200);
});

test("the cart adds delivery and keeps quantities", async ({ page }) => {
  await addToCart(page, DEMO, "grid-beanie", 2);
  await page.goto(`/${DEMO}/cart`);
  const main = page.getByRole("main");
  await expect(main.getByText("Grid Beanie", { exact: true })).toBeVisible();
  // 2 x R390 plus R40 delivery.
  await expect(main.getByText("R780").first()).toBeVisible();
  await expect(main.getByText("R820").first()).toBeVisible();
  await main.getByRole("button", { name: "Remove Grid Beanie", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your bag is empty" })).toBeVisible();
  await expect(main.getByText("Grid Beanie", { exact: true })).toHaveCount(0);
});

test("checkout sends the shopper to PayFast with the right total and no card details", async ({ page, browser }) => {
  const posts = await stubPayfast(page);
  await addToCart(page, DEMO, "grid-beanie");
  await page.goto(`/${DEMO}/cart`);
  await page.getByRole("button", { name: "Secure checkout", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/${DEMO}/checkout$`));

  // Step 1, contact; step 2, delivery address; step 3, payment.
  await page.getByLabel("Email", { exact: true }).fill("e2e-shopper@example.com");
  await page.getByRole("button", { name: "Continue to delivery" }).click();
  await page.getByLabel("Full name", { exact: true }).fill("Test Shopper");
  await page.getByLabel("Street address", { exact: true }).fill("12 Fox Street, Maboneng");
  await page.getByLabel("City", { exact: true }).fill("Johannesburg");
  await page.getByLabel("Postal code", { exact: true }).fill("2094");
  await page.getByRole("button", { name: "Continue to payment" }).click();
  // No card fields anywhere: the card goes in on PayFast's page.
  await expect(page.getByLabel(/card|cvv|expiry/i)).toHaveCount(0);
  // One Grid Beanie (R390) plus R40 delivery.
  await page.getByRole("button", { name: "Pay R430" }).click();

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
  const pay = page.getByRole("button", { name: /^Pay R/ });

  // No email: the contact step stays open and marks the field.
  await page.getByRole("button", { name: "Continue to delivery" }).click();
  await expect(page).toHaveURL(new RegExp(`/${DEMO}/checkout$`));
  const email = page.locator("#co-email");
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#co-email-error")).toHaveText("Required");
  await expect(page.getByRole("button", { name: "Continue to payment" })).toHaveCount(0);
  await expect(pay).toHaveCount(0);

  // No name or address: the delivery step stays open and marks each field.
  await email.fill("e2e-shopper@example.com");
  await page.getByRole("button", { name: "Continue to delivery" }).click();
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(page).toHaveURL(new RegExp(`/${DEMO}/checkout$`));
  for (const id of ["co-name", "co-street", "co-city", "co-code"]) {
    await expect(page.locator(`#${id}`)).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator(`#${id}-error`)).toHaveText("Required");
  }
  await expect(pay).toHaveCount(0);
});
