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

test("an address that isn't a store returns 404 with the not-found page", async ({ request }) => {
  for (const path of ["/no-such-store-here", "/.env", "/.git/config", "/CVS"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(404);
    expect(await res.text(), path).toContain("This page sold out, or never existed");
  }
});

test("pricing explains the trial, billing and refunds with motion and full text", async ({ page }) => {
  await page.goto("/pricing");
  for (const name of ["How the free trial works", "How billing works", "How refunds work"]) {
    const fig = page.getByRole("figure", { name });
    await fig.scrollIntoViewIfNeeded();
    await expect(fig).toBeVisible();
    await expect(fig).toHaveAttribute("data-play", /^(play|done|static)$/);
  }
  await expect(page.getByText("Pay yearly: coming soon. For now, every plan is billed monthly.")).toBeVisible();
});

test("home shows the store set-up film, which plays on screen", async ({ page }) => {
  await page.goto("/");
  const film = page.getByRole("figure", { name: "A store being set up on Kgosi" });
  await film.scrollIntoViewIfNeeded();
  await expect(film).toHaveAttribute("data-film", "playing");
  await page.getByRole("button", { name: "Pause the store set-up film" }).click();
  await expect(film).toHaveAttribute("data-film", "paused");
});

test.describe("for visitors who ask for less motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the film is a still list and the explainers rest on their final frame", async ({ page }) => {
    await page.goto("/");
    const film = page.getByRole("figure", { name: "A store being set up on Kgosi" });
    await expect(film).toHaveAttribute("data-film", "still");
    await expect(film.getByRole("listitem")).toHaveCount(6);

    await page.goto("/pricing");
    for (const name of ["How the free trial works", "How billing works", "How refunds work"]) {
      await expect(page.getByRole("figure", { name })).toHaveAttribute("data-play", "static");
    }
    await expect(page.locator("[data-reveal='waiting']")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Play again/ })).toHaveCount(0);
  });
});
