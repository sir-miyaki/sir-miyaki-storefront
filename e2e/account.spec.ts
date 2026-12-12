// Accounts: sign up, sign out, sign in, wrong password.
import { test, expect } from "@playwright/test";
import { dismissCookies, uniqueEmail } from "./helpers";

test("a shopper creates an account, signs out and signs back in", async ({ page }) => {
  const email = uniqueEmail("account");
  const password = "correct-horse-battery-1";

  await page.goto("/account");
  await dismissCookies(page);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("E2E Shopper");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

  // The session cookie can't be read by page scripts.
  const cookies = await page.context().cookies();
  const session = cookies.find((c) => c.name === "sm_session");
  expect(session?.httpOnly).toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toContain("sm_session");

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("a wrong password is refused without saying whether the email exists", async ({ page }) => {
  await page.goto("/account");
  await dismissCookies(page);
  await page.getByLabel("Email", { exact: true }).fill(uniqueEmail("nobody"));
  await page.getByLabel("Password", { exact: true }).fill("not-the-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page.getByText("Incorrect email or password")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
});
